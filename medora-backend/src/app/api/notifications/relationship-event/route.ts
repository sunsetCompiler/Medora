import { NextRequest, NextResponse } from "next/server";
import { verifyRequest, UnauthorizedError } from "@/lib/auth/verifyRequest";
import { getAdminFirestore } from "@/lib/firebaseAdmin";
import { sendExpoPush } from "@/lib/push/expoPush";
import {
  invPatientUid,
  invPatientName,
  invLinkedUid,
  invLinkedName,
  invDirection,
  isLinkedParty,
  type InvitationDoc,
} from "@/lib/invitations/shared";

// firebase-admin needs the Node.js runtime, not Edge.
export const runtime = "nodejs";

type RelationshipEvent = "created" | "accepted" | "declined" | "access-revoked";

/**
 * POST /api/notifications/relationship-event
 * Authorization: Bearer <Firebase ID token>
 *
 * Replaces the push-notification half of the Firebase Cloud Functions
 * `onInvitationWritten`/`onAccessRevoked` (Firestore triggers, which
 * require Blaze to deploy). Every underlying Firestore write this
 * reacts to (creating an invitation, accepting/declining, deleting a
 * caregiver record) is ALREADY a securely-authorized direct write from
 * the mobile client under the existing firestore.rules — this route
 * exists purely to send the accompanying push notification, which
 * nothing else can trigger without a server. It is intentionally not
 * itself the source of authorization for any data access.
 *
 * Two request shapes:
 *  - { invitationId, event: "created" | "accepted" | "declined" } —
 *    caller must be the patient or the linked party on that document
 *    (verified by reading the real invitation, not by trusting the
 *    body).
 *  - { patientUid, linkedUid, event: "access-revoked" } — no
 *    invitation document exists anymore (the relationship was already
 *    deleted by its owner), so this is authorized purely by requiring
 *    the caller's verified uid to equal `patientUid`. This is a
 *    notify-only action with no data-access consequence either way —
 *    the actual revocation already happened via the patient's own
 *    authorized Firestore delete before this is ever called.
 */
export async function POST(request: NextRequest) {
  let caller;
  try {
    caller = await verifyRequest(request);
  } catch (err) {
    if (err instanceof UnauthorizedError) return NextResponse.json({ error: err.message }, { status: 401 });
    throw err;
  }

  try {
    return await handleEvent(request, caller);
  } catch (err) {
    // A transient Firestore/Expo hiccup here shouldn't surface as a raw
    // 500 with no context — this route only ever sends a best-effort
    // push notification, never mutates data, so "failed to notify" is
    // the accurate, safe thing to report either way.
    console.error("[medora] /api/notifications/relationship-event failed", err);
    return NextResponse.json({ error: "Could not send this notification right now." }, { status: 500 });
  }
}

async function handleEvent(request: NextRequest, caller: { uid: string; email: string | null }) {
  const body = await request.json().catch(() => null);
  const event = body?.event as RelationshipEvent | undefined;
  if (!event) return NextResponse.json({ error: "event is required." }, { status: 400 });

  const db = getAdminFirestore();

  if (event === "access-revoked") {
    const { patientUid, linkedUid } = body ?? {};
    if (typeof patientUid !== "string" || typeof linkedUid !== "string") {
      return NextResponse.json({ error: "patientUid and linkedUid are required." }, { status: 400 });
    }
    if (caller.uid !== patientUid) {
      return NextResponse.json({ error: "Only the patient can send this notification." }, { status: 403 });
    }

    const [linkedSnap, patientSnap] = await Promise.all([
      db.doc(`users/${linkedUid}`).get(),
      db.doc(`users/${patientUid}`).get(),
    ]);
    const token = linkedSnap.data()?.pushToken as string | undefined;
    if (token) {
      const patientName = (patientSnap.data()?.displayName as string) || "A Medora user";
      await sendExpoPush(token, "Access removed", `Your access to ${patientName}'s Medora information has been removed.`, {
        screen: "family",
      });
    }
    return NextResponse.json({ ok: true });
  }

  const invitationId = body?.invitationId;
  if (typeof invitationId !== "string" || !invitationId) {
    return NextResponse.json({ error: "invitationId is required." }, { status: 400 });
  }

  const snap = await db.doc(`caregiverInvitations/${invitationId}`).get();
  if (!snap.exists) return NextResponse.json({ error: "This invitation no longer exists." }, { status: 404 });
  const invitation = snap.data() as InvitationDoc;

  const patientUid = invPatientUid(invitation);
  const linkedUid = invLinkedUid(invitation);
  const isPatient = caller.uid === patientUid;
  const isLinked = isLinkedParty(invitation, caller.uid, caller.email);
  if (!isPatient && !isLinked) {
    return NextResponse.json({ error: "You're not part of this invitation." }, { status: 403 });
  }

  const direction = invDirection(invitation);
  const patientName = invPatientName(invitation);
  const linkedName = invLinkedName(invitation) || "Someone";

  async function pushTokenFor(uid: string): Promise<string | undefined> {
    const s = await db.doc(`users/${uid}`).get();
    return s.data()?.pushToken as string | undefined;
  }

  if (event === "created") {
    if (direction === "patient_initiated" && linkedUid) {
      const token = await pushTokenFor(linkedUid);
      if (token) await sendExpoPush(token, "New Medora invitation", `${patientName} invited you to help with their care.`, { screen: "invitations" });
    } else if (direction === "linked_user_initiated" && patientUid) {
      const token = await pushTokenFor(patientUid);
      if (token) await sendExpoPush(token, "New connection request", `${linkedName} says they're your family member/caregiver and would like access.`, { screen: "family" });
    }
  } else if (event === "accepted") {
    if (direction === "linked_user_initiated" && linkedUid) {
      const token = await pushTokenFor(linkedUid);
      if (token) await sendExpoPush(token, "Request approved", `${patientName} approved your request.`, { screen: "caregiver-dashboard" });
    }
    // Patient-initiated acceptance already notifies the patient inline from /api/invitations/accept.
  } else if (event === "declined") {
    if (direction === "patient_initiated" && patientUid) {
      const token = await pushTokenFor(patientUid);
      if (token) await sendExpoPush(token, "Invitation declined", `${linkedName} declined your invitation.`, { screen: "family" });
    } else if (direction === "linked_user_initiated" && linkedUid) {
      const token = await pushTokenFor(linkedUid);
      if (token) await sendExpoPush(token, "Request declined", `${patientName} declined your request.`, { screen: "connect-patient" });
    }
  }

  return NextResponse.json({ ok: true });
}
