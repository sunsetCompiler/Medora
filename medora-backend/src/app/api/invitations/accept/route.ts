import { NextRequest, NextResponse } from "next/server";
import { verifyRequest, UnauthorizedError } from "@/lib/auth/verifyRequest";
import { getAdminFirestore } from "@/lib/firebaseAdmin";
import { sendExpoPush } from "@/lib/push/expoPush";
import {
  invPatientUid,
  invPatientName,
  invLinkedName,
  invLinkedEmail,
  invRelationshipType,
  invRelationshipLabel,
  invDirection,
  invIsExpired,
  type InvitationDoc,
} from "@/lib/invitations/shared";

// firebase-admin needs the Node.js runtime, not Edge.
export const runtime = "nodejs";

/**
 * POST /api/invitations/accept
 * body: { invitationId: string }
 * Authorization: Bearer <Firebase ID token>
 *
 * Replaces the privileged half of the Firebase Cloud Function
 * `onInvitationWritten` (creating users/{patientUid}/caregivers/
 * {acceptingUid} once an invitee accepts). The accepting party is
 * never the patient, so firestore.rules correctly refuses to let them
 * write that document directly (`allow write: if isOwner(uid)`) — this
 * route performs the write server-side via the Admin SDK, which
 * bypasses security rules, which is exactly why every check below
 * happens BEFORE that write, not instead of it:
 *
 *   1. Verify the caller's Firebase ID token (never trust a
 *      client-supplied uid).
 *   2. Load the invitation and confirm it's still pending and
 *      unexpired.
 *   3. Confirm it's a patient-initiated invitation (a linked-user-
 *      initiated request is approved by the PATIENT, via their own
 *      already-authorized direct Firestore write in the app — this
 *      route is not involved in that path at all).
 *   4. Confirm the invitation's addressed email matches the caller's
 *      OWN verified email — this is what stops an unrelated
 *      authenticated account from hijacking someone else's invitation
 *      link.
 *   5. Only then, atomically (one transaction): create the
 *      relationship record AND flip the invitation to "accepted" —
 *      so a client retry/double-tap can never produce two writes or a
 *      half-applied state.
 */
export async function POST(request: NextRequest) {
  let caller;
  try {
    caller = await verifyRequest(request);
  } catch (err) {
    if (err instanceof UnauthorizedError) return NextResponse.json({ error: err.message }, { status: 401 });
    throw err;
  }

  const body = await request.json().catch(() => null);
  const invitationId = body?.invitationId;
  if (typeof invitationId !== "string" || !invitationId) {
    return NextResponse.json({ error: "invitationId is required." }, { status: 400 });
  }
  if (!caller.email) {
    return NextResponse.json({ error: "Your account has no verified email to match this invitation against." }, { status: 400 });
  }

  const db = getAdminFirestore();
  const invitationRef = db.doc(`caregiverInvitations/${invitationId}`);

  try {
    const result = await db.runTransaction(async (tx) => {
      const snap = await tx.get(invitationRef);
      if (!snap.exists) throw new RouteError(404, "This invitation no longer exists.");
      const invitation = snap.data() as InvitationDoc;

      if (invitation.status !== "pending") throw new RouteError(409, "This invitation has already been responded to.");
      if (invIsExpired(invitation)) throw new RouteError(410, "This invitation has expired. Ask them to send a new one.");
      if (invDirection(invitation) !== "patient_initiated") {
        throw new RouteError(400, "This request must be approved by the patient, not accepted here.");
      }
      const linkedEmail = invLinkedEmail(invitation);
      if (!linkedEmail || linkedEmail.toLowerCase() !== caller.email!.toLowerCase()) {
        throw new RouteError(403, "This invitation was sent to a different email address.");
      }

      const patientUid = invPatientUid(invitation);
      if (!patientUid) throw new RouteError(500, "This invitation is missing its patient.");

      const relationshipRef = db.doc(`users/${patientUid}/caregivers/${caller.uid}`);
      tx.set(relationshipRef, {
        id: caller.uid,
        name: invLinkedName(invitation) || caller.email,
        relationship: invRelationshipLabel(invitation),
        relationshipType: invRelationshipType(invitation),
        email: linkedEmail,
        permissions: invitation.permissions ?? {},
        caregiverUid: caller.uid,
      });
      tx.set(
        invitationRef,
        { status: "accepted", linkedUid: caller.uid, caregiverUid: caller.uid, respondedAt: new Date().toISOString() },
        { merge: true }
      );

      return { patientUid, patientName: invPatientName(invitation), linkedName: invLinkedName(invitation) || caller.email! };
    });

    // Best-effort — the relationship is already active regardless of whether this succeeds.
    const patientSnap = await db.doc(`users/${result.patientUid}`).get();
    const token = patientSnap.data()?.pushToken as string | undefined;
    if (token) {
      await sendExpoPush(token, "Invitation accepted", `${result.linkedName} accepted your invitation.`, { screen: "family" });
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof RouteError) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("[medora] /api/invitations/accept failed", err);
    return NextResponse.json({ error: "Something went wrong accepting this invitation. Please try again." }, { status: 500 });
  }
}

class RouteError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}
