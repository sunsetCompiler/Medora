/**
 * Real transactional email delivery for patient-initiated invitations
 * sent to an email address with no existing Medora account (Part 5 of
 * the three-role spec — "do NOT fake email delivery, do NOT merely
 * console.log the email"). Fires as a Firestore trigger the instant
 * lib/firebase/caregiverInvitations.ts's sendCaregiverInvitation()
 * creates the invitation document — no separate client call needed,
 * and no client ever sees or needs the email provider's credentials.
 *
 * Provider: Resend (https://resend.com), called directly over HTTPS —
 * no SDK dependency needed. Requires two things configured on the
 * Firebase project before this can actually deliver anything (see
 * README_ENV.md in this directory):
 *   - Secret RESEND_API_KEY (`firebase functions:secrets:set RESEND_API_KEY`)
 *   - Param RESEND_FROM_EMAIL, a verified sending address/domain on the
 *     Resend account. Until this is set to a real verified sender,
 *     every send falls back to Resend's shared onboarding@resend.dev
 *     address and is logged as a loud warning + recorded on the
 *     invitation doc as `emailStatus: "sent_test_sender"` (NOT plain
 *     "sent") — so a misconfigured production deployment is
 *     observable, not silently indistinguishable from a real send.
 * Until RESEND_API_KEY is set at all, this function logs a clear
 * "not configured" error and marks `emailStatus` as "failed" — it
 * never silently pretends to have sent anything.
 */

import { onDocumentCreated } from "firebase-functions/v2/firestore";
import { defineSecret, defineString } from "firebase-functions/params";
import * as logger from "firebase-functions/logger";
import { getFirestore, Timestamp } from "firebase-admin/firestore";

const DEFAULT_FROM = "Medora <onboarding@resend.dev>";

const RESEND_API_KEY = defineSecret("RESEND_API_KEY");
const RESEND_FROM_EMAIL = defineString("RESEND_FROM_EMAIL", { default: DEFAULT_FROM });
// Optional — if unset, the email simply omits the app-store links and
// falls back to plain "download Medora" copy with no dead link.
const IOS_APP_STORE_URL = defineString("IOS_APP_STORE_URL", { default: "" });
const ANDROID_PLAY_STORE_URL = defineString("ANDROID_PLAY_STORE_URL", { default: "" });

interface InvitationDoc {
  direction?: "patient_initiated" | "linked_user_initiated";
  patientUid?: string;
  patientName?: string;
  inviterName?: string; // legacy field name
  linkedUid?: string;
  caregiverUid?: string; // legacy field name
  linkedEmail?: string;
  caregiverEmail?: string; // legacy field name
  linkedName?: string;
  caregiverName?: string; // legacy field name
  relationshipType?: "family_member" | "caregiver";
  relationshipLabel?: string;
  expiresAt?: Timestamp | null;
}

function buildInviteLink(invitationId: string, relationshipType: string, patientName: string): string {
  const params = new URLSearchParams({ role: relationshipType, name: patientName });
  return `medoramobile://invite/${invitationId}?${params.toString()}`;
}

/**
 * Guarantees the sender NAME "Medora" is present in the From header
 * even if an operator configures RESEND_FROM_EMAIL as a bare address
 * (e.g. "invites@yourdomain.com") rather than the "Name <email>" form —
 * so recipients always see "Medora" in their inbox, not a raw address.
 * Also reports whether this is still the unconfigured shared/test
 * sender, so callers can flag that distinctly rather than let it look
 * production-ready.
 */
function resolveFromAddress(): { address: string; isTestSender: boolean } {
  const configured = RESEND_FROM_EMAIL.value().trim();
  if (!configured || configured === DEFAULT_FROM) {
    return { address: DEFAULT_FROM, isTestSender: true };
  }
  const hasDisplayName = /^[^<>]+<[^<>]+>$/.test(configured);
  return { address: hasDisplayName ? configured : `Medora <${configured}>`, isTestSender: false };
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
}

/** Strips control characters (newlines etc.) from values that end up in a single-line context (subject, greeting) — defensive hygiene against a patient's own display name containing unexpected characters, not a real injection vector given delivery goes through Resend's JSON API rather than raw SMTP headers. */
function sanitizeLine(value: string): string {
  return value.replace(/[\r\n]+/g, " ").trim();
}

function formatExpiry(expiresAt: Timestamp | null | undefined): string | null {
  if (!expiresAt) return null;
  try {
    return expiresAt.toDate().toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
  } catch {
    return null;
  }
}

function roleLabelFor(relationshipType: string, relationshipLabel: string): string {
  if (relationshipType === "caregiver") return "professional caregiver";
  return relationshipLabel ? `family member (${relationshipLabel.toLowerCase()})` : "family member";
}

interface EmailContentOptions {
  patientName: string;
  recipientName: string;
  relationshipType: string;
  relationshipLabel: string;
  inviteLink: string;
  expiryText: string | null;
}

function buildEmailHtml(opts: EmailContentOptions): string {
  const roleLabel = roleLabelFor(opts.relationshipType, opts.relationshipLabel);
  const safePatientName = escapeHtml(opts.patientName);
  const safeRecipientName = escapeHtml(opts.recipientName);
  const safeRoleLabel = escapeHtml(roleLabel);

  const accessExplanation = opts.relationshipType === "caregiver"
    ? `You'll only be able to see the specific medication and care information ${safePatientName} chooses to share with you — nothing more, and they can change or remove your access at any time.`
    : `You'll only be able to see the specific information ${safePatientName} chooses to share with you — nothing more, and they can change or remove your access at any time.`;

  const storeLinks = [
    IOS_APP_STORE_URL.value() ? `<a href="${escapeHtml(IOS_APP_STORE_URL.value())}" style="color:#171717;">iPhone</a>` : "",
    ANDROID_PLAY_STORE_URL.value() ? `<a href="${escapeHtml(ANDROID_PLAY_STORE_URL.value())}" style="color:#171717;">Android</a>` : "",
  ].filter(Boolean).join(" &nbsp;&middot;&nbsp; ");

  const installNote = storeLinks
    ? `Don't have the Medora app yet? Get it for ${storeLinks}, then open the link above again to accept.`
    : `Don't have the Medora app yet? Tapping "Accept Invitation" above will guide you through creating an account first — your role is already set from this invitation.`;

  const expiryNote = opts.expiryText
    ? `<p style="font-size:13px;color:#737373;margin:0 0 16px;">This invitation expires on ${escapeHtml(opts.expiryText)}.</p>`
    : "";

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<meta name="color-scheme" content="light" />
<title>You've been invited to Medora</title>
<style>
  @media only screen and (max-width: 480px) {
    .medora-container { width: 100% !important; padding: 24px 20px !important; }
    .medora-card { padding: 24px 20px !important; }
  }
</style>
</head>
<body style="margin:0;padding:0;background-color:#F5F5F3;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#F5F5F3;">
    <tr>
      <td align="center" style="padding:32px 16px;">
        <table role="presentation" width="600" class="medora-container" cellpadding="0" cellspacing="0" style="width:600px;max-width:100%;">
          <tr>
            <td style="padding-bottom:24px;text-align:center;">
              <span style="display:inline-block;width:40px;height:40px;line-height:40px;border-radius:12px;background:#171717;color:#ffffff;font-size:18px;font-weight:700;font-family:-apple-system,Helvetica,Arial,sans-serif;">M</span>
              <div style="margin-top:8px;font-size:15px;font-weight:700;color:#171717;font-family:-apple-system,Helvetica,Arial,sans-serif;letter-spacing:0.3px;">MEDORA</div>
            </td>
          </tr>
          <tr>
            <td class="medora-card" style="background:#ffffff;border-radius:20px;padding:36px 32px;font-family:-apple-system,Helvetica,Arial,sans-serif;color:#171717;">
              <h1 style="margin:0 0 16px;font-size:21px;line-height:1.3;font-weight:700;">You've been invited to Medora</h1>
              <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#404040;">
                Hi ${safeRecipientName || "there"},
              </p>
              <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#404040;">
                <strong>${safePatientName}</strong> has invited you to join <strong>Medora</strong> as their
                ${safeRoleLabel}. Medora is a medication and care app that lets someone safely share a
                permission-controlled view of their care with people they trust.
              </p>
              <p style="margin:0 0 24px;font-size:15px;line-height:1.6;color:#404040;">
                ${accessExplanation}
              </p>
              <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 8px;">
                <tr>
                  <td align="center" style="border-radius:999px;background:#171717;">
                    <a href="${opts.inviteLink}" style="display:inline-block;padding:14px 32px;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:999px;font-family:-apple-system,Helvetica,Arial,sans-serif;">
                      Accept Invitation
                    </a>
                  </td>
                </tr>
              </table>
              ${expiryNote}
              <p style="margin:16px 0 0;font-size:13px;line-height:1.5;color:#737373;">
                ${installNote}
              </p>
              <hr style="border:none;border-top:1px solid #e5e5e5;margin:28px 0;" />
              <p style="margin:0;font-size:12px;line-height:1.6;color:#a3a3a3;">
                This invitation was sent because someone entered your email address on Medora. If you
                don't recognize or trust ${safePatientName}, you can safely ignore this email — no account
                or access is created unless you accept.
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:20px 8px;text-align:center;font-family:-apple-system,Helvetica,Arial,sans-serif;font-size:12px;color:#a3a3a3;">
              Medora &middot; Medication &amp; care, shared safely
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function buildEmailText(opts: EmailContentOptions): string {
  const roleLabel = roleLabelFor(opts.relationshipType, opts.relationshipLabel);
  const greeting = opts.recipientName ? `Hi ${opts.recipientName},` : "Hi there,";
  const accessExplanation = opts.relationshipType === "caregiver"
    ? `You'll only be able to see the specific medication and care information ${opts.patientName} chooses to share with you — nothing more, and they can change or remove your access at any time.`
    : `You'll only be able to see the specific information ${opts.patientName} chooses to share with you — nothing more, and they can change or remove your access at any time.`;
  const expiryLine = opts.expiryText ? `\nThis invitation expires on ${opts.expiryText}.\n` : "";

  return [
    greeting,
    "",
    `${opts.patientName} has invited you to join Medora as their ${roleLabel}.`,
    "Medora is a medication and care app that lets someone safely share a permission-controlled view of their care with people they trust.",
    "",
    accessExplanation,
    "",
    `Accept the invitation: ${opts.inviteLink}`,
    expiryLine,
    "Don't have the Medora app yet? Opening the link above will guide you through creating an account first — your role is already set from this invitation.",
    "",
    `This invitation was sent because someone entered your email address on Medora. If you don't recognize or trust ${opts.patientName}, you can safely ignore this email — no account or access is created unless you accept.`,
    "",
    "— Medora",
  ].join("\n");
}

async function sendViaResend(to: string, subject: string, html: string, text: string): Promise<boolean> {
  const apiKey = RESEND_API_KEY.value();
  if (!apiKey) {
    logger.error("RESEND_API_KEY is not configured — cannot send invitation email. Set it with `firebase functions:secrets:set RESEND_API_KEY`.");
    return false;
  }

  const { address: from, isTestSender } = resolveFromAddress();
  if (isTestSender) {
    logger.warn(
      "⚠ PRODUCTION WARNING: sending invitation email from Resend's shared test sender (onboarding@resend.dev) because RESEND_FROM_EMAIL is not configured. " +
      "This works for testing but looks untrustworthy in a real inbox and may hurt deliverability. " +
      "Set RESEND_FROM_EMAIL to a verified sender on your own domain before real launch — see README_ENV.md."
    );
  }

  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ from, to: [to], subject, html, text }),
      });
      if (res.ok) return true;
      logger.error(`Resend API returned ${res.status} on attempt ${attempt}`, await res.text().catch(() => ""));
    } catch (err) {
      logger.error(`Failed to reach Resend on attempt ${attempt}`, err);
    }
    if (attempt === 1) await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  return false;
}

/**
 * Fires on every new invitation document. Only sends an email for the
 * case that actually needs one: a patient-initiated invitation to an
 * email address with no existing Medora account yet (`linkedUid`/
 * `caregiverUid` unset). An invitation to an existing account is
 * surfaced entirely in-app (the recipient sees it next time they open
 * Medora); a linked-user-initiated connection REQUEST notifies the
 * PATIENT instead, via relationshipNotifications.ts's push (that
 * patient already has an account by definition).
 */
export const sendInvitationEmail = onDocumentCreated(
  { document: "caregiverInvitations/{invitationId}", secrets: [RESEND_API_KEY] },
  async (event) => {
    const snap = event.data;
    if (!snap) return;
    const invitation = snap.data() as InvitationDoc;

    const direction = invitation.direction ?? "patient_initiated";
    if (direction !== "patient_initiated") return; // handled by relationshipNotifications.ts instead

    const linkedUid = invitation.linkedUid ?? invitation.caregiverUid;
    if (linkedUid) return; // recipient already has an account — surfaced in-app, no email needed

    const toEmail = invitation.linkedEmail ?? invitation.caregiverEmail;
    if (!toEmail) return;

    const patientName = sanitizeLine(invitation.patientName ?? invitation.inviterName ?? "A Medora user");
    const recipientName = sanitizeLine(invitation.linkedName ?? invitation.caregiverName ?? "");
    const relationshipType = invitation.relationshipType ?? "family_member";
    const relationshipLabel = sanitizeLine(invitation.relationshipLabel ?? "");
    const expiryText = formatExpiry(invitation.expiresAt);

    const inviteLink = buildInviteLink(event.params.invitationId, relationshipType, patientName);
    const contentOpts: EmailContentOptions = {
      patientName,
      recipientName,
      relationshipType,
      relationshipLabel,
      inviteLink,
      expiryText,
    };
    const html = buildEmailHtml(contentOpts);
    const text = buildEmailText(contentOpts);
    const subject = sanitizeLine(`${patientName} invited you to join Medora`);

    const sent = await sendViaResend(toEmail, subject, html, text);
    const { isTestSender } = resolveFromAddress();

    await getFirestore()
      .doc(`caregiverInvitations/${event.params.invitationId}`)
      .set(
        {
          emailStatus: sent ? (isTestSender ? "sent_test_sender" : "sent") : "failed",
          emailAttemptedAt: new Date().toISOString(),
        },
        { merge: true }
      );
  }
);
