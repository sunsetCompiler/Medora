import { NextRequest, NextResponse } from "next/server";
import { verifyRequest, UnauthorizedError } from "@/lib/auth/verifyRequest";
import { getAdminFirestore } from "@/lib/firebaseAdmin";
import { sendInvitationViaResend, formatExpiry, sanitizeLine } from "@/lib/email/invitationEmail";
import {
  invPatientUid,
  invPatientName,
  invLinkedUid,
  invLinkedEmail,
  invLinkedName,
  invRelationshipType,
  invRelationshipLabel,
  invDirection,
  type InvitationDoc,
} from "@/lib/invitations/shared";

// firebase-admin and Resend's fetch call both need the Node.js runtime
// (not Edge) — explicit here to match this codebase's convention for
// every other Node-dependent route, and to guard against a future
// Next.js default-runtime change.
export const runtime = "nodejs";

/**
 * POST /api/invitations/send-email
 * body: { invitationId: string }
 * Authorization: Bearer <Firebase ID token>
 *
 * Replaces the Firebase Cloud Function `sendInvitationEmail` (a
 * Firestore onCreate trigger, which requires the Blaze billing plan
 * to deploy). Since Medora must stay on the free Spark plan, the
 * mobile app calls this route directly right after it creates a
 * patient-initiated invitation document with no matching account —
 * functionally identical (same template, same escaping, same
 * production-sender enforcement, same expiry copy), just invoked over
 * HTTP instead of by a Firestore trigger.
 *
 * The caller's identity comes ONLY from the verified ID token — never
 * from the request body. A patient can only trigger this for an
 * invitation THEY created; sending someone else's invitation email is
 * refused with 403, not silently ignored.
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

  const db = getAdminFirestore();
  const ref = db.doc(`caregiverInvitations/${invitationId}`);
  const snap = await ref.get();
  if (!snap.exists) {
    return NextResponse.json({ error: "This invitation no longer exists." }, { status: 404 });
  }
  const invitation = snap.data() as InvitationDoc;

  const patientUid = invPatientUid(invitation);
  if (patientUid !== caller.uid) {
    return NextResponse.json({ error: "You didn't send this invitation." }, { status: 403 });
  }
  if (invDirection(invitation) !== "patient_initiated") {
    return NextResponse.json({ error: "Only patient-sent invitations have an email to send." }, { status: 400 });
  }
  if (invLinkedUid(invitation)) {
    // The recipient already has an account — nothing to email, they're notified in-app/via push instead.
    return NextResponse.json({ ok: true, skipped: "recipient-has-account" });
  }
  if (invitation.emailStatus) {
    // Already attempted (e.g. a duplicate/retried client call) — idempotent no-op rather than re-sending.
    return NextResponse.json({ ok: true, skipped: "already-attempted", emailStatus: invitation.emailStatus });
  }

  const toEmail = invLinkedEmail(invitation);
  if (!toEmail) {
    return NextResponse.json({ error: "This invitation has no recipient email." }, { status: 400 });
  }

  const patientName = sanitizeLine(invPatientName(invitation));
  const recipientName = sanitizeLine(invLinkedName(invitation));
  const relationshipType = invRelationshipType(invitation);
  const relationshipLabel = sanitizeLine(invRelationshipLabel(invitation));
  const expiryText = formatExpiry(invitation.expiresAt?.toDate() ?? null);

  const params = new URLSearchParams({ role: relationshipType, name: patientName });
  const inviteLink = `medoramobile://invite/${invitationId}?${params.toString()}`;

  const { sent, isTestSender } = await sendInvitationViaResend(toEmail, {
    patientName,
    recipientName,
    relationshipType,
    relationshipLabel,
    inviteLink,
    expiryText,
  });

  await ref.set(
    {
      emailStatus: sent ? (isTestSender ? "sent_test_sender" : "sent") : "failed",
      emailAttemptedAt: new Date().toISOString(),
    },
    { merge: true }
  );

  return NextResponse.json({ ok: sent, emailStatus: sent ? (isTestSender ? "sent_test_sender" : "sent") : "failed" });
}
