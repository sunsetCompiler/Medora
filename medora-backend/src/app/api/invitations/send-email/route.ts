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
// This route makes a real network call to Resend after its claim
// transaction commits — give it more headroom than the platform
// default so a slow-but-eventually-successful send doesn't get killed
// mid-flight (see STALE_CLAIM_MS below for what happens if it still does).
export const maxDuration = 30;

// If the function is killed between claiming the send
// (emailStatus: "sending") and recording the final result, the
// invitation would otherwise be stuck at "sending" forever — the very
// next request would see a truthy emailStatus and skip permanently. A
// claim older than this is treated as abandoned rather than in
// flight, so a genuinely stuck invitation can self-heal on the next
// "resend" tap instead of requiring a manual Firestore edit. Long
// enough that two real, near-simultaneous calls (the actual race this
// claim exists to prevent) are never both treated as stale.
const STALE_CLAIM_MS = 60_000;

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

  // A plain get()-then-set() has a real race: two near-simultaneous
  // calls for the same invitation (a double-tap on "resend," or a
  // client retry after a slow/ambiguous response) could both read
  // emailStatus as unset before either write landed, and both go on
  // to send the email. The transaction atomically "claims" the send
  // (marking emailStatus "sending") — Firestore serializes conflicting
  // transactions, so only one caller can ever win that claim; the
  // actual Resend call happens outside the transaction, since a slow
  // network call has no place inside one.
  let claim: {
    toEmail: string;
    patientName: string;
    recipientName: string;
    relationshipType: string;
    relationshipLabel: string;
    expiryText: string | null;
  } | null = null;

  try {
    claim = await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) throw new RouteError(404, "This invitation no longer exists.");
      const invitation = snap.data() as InvitationDoc;

      const patientUid = invPatientUid(invitation);
      if (patientUid !== caller.uid) throw new RouteError(403, "You didn't send this invitation.");
      if (invDirection(invitation) !== "patient_initiated") {
        throw new RouteError(400, "Only patient-sent invitations have an email to send.");
      }
      if (invLinkedUid(invitation)) {
        // The recipient already has an account — nothing to email, they're notified in-app/via push instead.
        throw new SkipSignal("recipient-has-account");
      }
      const claimIsStale =
        invitation.emailStatus === "sending" &&
        (!invitation.emailAttemptedAt || Date.now() - new Date(invitation.emailAttemptedAt).getTime() > STALE_CLAIM_MS);
      if (invitation.emailStatus && !claimIsStale) {
        // Already attempted or currently being attempted by a concurrent call — idempotent no-op.
        throw new SkipSignal("already-attempted", invitation.emailStatus);
      }

      const toEmail = invLinkedEmail(invitation);
      if (!toEmail) throw new RouteError(400, "This invitation has no recipient email.");

      tx.set(ref, { emailStatus: "sending", emailAttemptedAt: new Date().toISOString() }, { merge: true });

      return {
        toEmail,
        patientName: sanitizeLine(invPatientName(invitation)),
        recipientName: sanitizeLine(invLinkedName(invitation)),
        relationshipType: invRelationshipType(invitation),
        relationshipLabel: sanitizeLine(invRelationshipLabel(invitation)),
        expiryText: formatExpiry(invitation.expiresAt?.toDate() ?? null),
      };
    });
  } catch (err) {
    if (err instanceof SkipSignal) return NextResponse.json({ ok: true, skipped: err.reason, emailStatus: err.emailStatus });
    if (err instanceof RouteError) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("[medora] /api/invitations/send-email failed to claim send", err);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }

  const params = new URLSearchParams({ role: claim.relationshipType, name: claim.patientName });
  const inviteLink = `medoramobile://invite/${invitationId}?${params.toString()}`;

  const { sent, isTestSender } = await sendInvitationViaResend(claim.toEmail, {
    patientName: claim.patientName,
    recipientName: claim.recipientName,
    relationshipType: claim.relationshipType,
    relationshipLabel: claim.relationshipLabel,
    inviteLink,
    expiryText: claim.expiryText,
  });

  const emailStatus = sent ? (isTestSender ? "sent_test_sender" : "sent") : "failed";
  await ref.set({ emailStatus, emailAttemptedAt: new Date().toISOString() }, { merge: true });

  return NextResponse.json({ ok: sent, emailStatus });
}

class RouteError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

class SkipSignal extends Error {
  constructor(public reason: string, public emailStatus?: string) {
    super(reason);
  }
}
