import { NextRequest, NextResponse } from "next/server";
import type { Firestore } from "firebase-admin/firestore";
import { verifyRequest, UnauthorizedError } from "@/lib/auth/verifyRequest";
import { getAdminAuth, getAdminFirestore, getAdminStorage } from "@/lib/firebaseAdmin";
import { corsHeaders, corsPreflight } from "@/lib/cors";
import { sendAccountDeletedConfirmation } from "@/lib/email/accountDeletedEmail";

export const runtime = "nodejs";

const USER_SUBCOLLECTIONS = [
  "prescriptions",
  "medicines",
  "appointments",
  "caregivers",
  "wellness",
  "emergency",
  "schedule",
  // Written by medora-backend's own missed-dose cron job
  // (src/app/api/cron/missed-dose-check) — previously missing here,
  // meaning it silently survived account deletion indefinitely.
  "missedDoseAlerts",
];

// A single Firestore batch caps out at 500 operations — commit()
// throws past that, which would otherwise leave a subcollection like
// missedDoseAlerts (one doc per missed dose per medicine per day)
// only partially deleted for any long-time user who's accumulated
// more than 500 of them, and fail the whole deletion request outright.
const BATCH_LIMIT = 500;

async function deleteDocs(db: Firestore, docs: FirebaseFirestore.QueryDocumentSnapshot[]) {
  for (let i = 0; i < docs.length; i += BATCH_LIMIT) {
    const batch = db.batch();
    for (const doc of docs.slice(i, i + BATCH_LIMIT)) batch.delete(doc.ref);
    await batch.commit();
  }
}

async function deleteCollection(db: Firestore, ref: FirebaseFirestore.CollectionReference) {
  const snap = await ref.get();
  if (snap.empty) return;
  await deleteDocs(db, snap.docs);
}

async function deleteQuery(db: Firestore, query: FirebaseFirestore.Query) {
  const snap = await query.get();
  if (snap.empty) return;
  await deleteDocs(db, snap.docs);
}

export async function OPTIONS(request: NextRequest) {
  return corsPreflight(request);
}

/**
 * POST /api/account/delete
 * Authorization: Bearer <Firebase ID token>
 *
 * The medora-web "Delete Account" page's only action. Removes every
 * piece of Firestore data this account owns, any dangling
 * caregiver-invitation or caregiver-access references to it, then the
 * Firebase Authentication user itself — via the Admin SDK, since none
 * of this is something Firestore's security rules let a client delete
 * directly (see firestore.rules: there is deliberately no client-side
 * `allow delete` on `users/{uid}` or its subcollections).
 */
export async function POST(request: NextRequest) {
  const headers = corsHeaders(request.headers.get("origin"));

  try {
    const caller = await verifyRequest(request);
    const db = getAdminFirestore();
    const { uid } = caller;

    for (const sub of USER_SUBCOLLECTIONS) {
      await deleteCollection(db, db.collection(`users/${uid}/${sub}`));
    }

    const userRef = db.doc(`users/${uid}`);
    const userSnap = await userRef.get();
    const email = (userSnap.data()?.email as string | undefined) ?? caller.email?.toLowerCase();
    const displayName = (userSnap.data()?.displayName as string | undefined) ?? null;

    await userRef.delete();
    if (email) {
      await db.doc(`usersByEmail/${email}`).delete();
    }

    // Dangling invitations naming this uid under either the current or legacy field names.
    for (const field of ["patientUid", "inviterUid", "linkedUid", "caregiverUid"]) {
      await deleteQuery(db, db.collection("caregiverInvitations").where(field, "==", uid));
    }

    // This account's own caregiver-access entries under OTHER patients.
    await deleteQuery(db, db.collectionGroup("caregivers").where("caregiverUid", "==", uid));

    // Uploaded prescription/appointment files (see medora-mobile's
    // lib/firebase/storage.ts) — deleteFiles({prefix}) removes every
    // object under this uid's own Storage folder. A failure here is
    // still non-blocking (the Auth user deletion below proceeds
    // regardless — a full account-deletion request completing matters
    // more than retrying a Storage hiccup inline), but it MUST be
    // logged: this uid is the only handle that could ever be used to
    // find and manually purge these files afterward, and once the Auth
    // user is deleted a few lines down, there is no other record that
    // this deletion — and therefore this potential orphan — ever
    // happened. Previously this was a bare `.catch(() => {})` with zero
    // record of failure; these are PHI (prescription photos) left
    // unrecoverable with no way to even know they exist.
    await getAdminStorage()
      .bucket()
      .deleteFiles({ prefix: `users/${uid}/`, force: true })
      .catch((err) => {
        console.error(
          `[medora] account deletion: Storage cleanup failed for uid=${uid} — files under users/${uid}/ may be orphaned:`,
          err instanceof Error ? err.message : err
        );
      });

    await getAdminAuth().deleteUser(uid);

    // Best-effort and last — the account is already fully gone by this
    // point, so a Resend failure here is purely a missed courtesy
    // email, never a reason to report the deletion itself as failed.
    if (email) {
      await sendAccountDeletedConfirmation(email, displayName).catch(() => {});
    }

    return NextResponse.json({ ok: true }, { headers });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401, headers });
    }
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500, headers });
  }
}
