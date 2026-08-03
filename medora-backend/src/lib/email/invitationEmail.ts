import "server-only";
import { escapeHtml, sanitizeLine, sendEmailViaResend, renderEmailLayout, plainTextFooter, type SendResult } from "./shared";

/**
 * Invitation email template + Resend delivery — migrated from the
 * (now-unused-in-production) Firebase Cloud Function
 * medora-mobile/firebase-functions/src/invitationEmail.ts. The
 * template, escaping, plain-text fallback, expiry copy, and
 * production-sender enforcement are preserved exactly; only the
 * runtime (Next.js route handler instead of a Firestore trigger) and
 * config source (process.env instead of firebase-functions/params)
 * changed. Escaping and Resend delivery now live in ./shared, reused
 * by every other transactional email template.
 */

export { sanitizeLine };

export function formatExpiry(expiresAt: Date | null | undefined): string | null {
  if (!expiresAt) return null;
  try {
    return expiresAt.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
  } catch {
    return null;
  }
}

function roleLabelFor(relationshipType: string, relationshipLabel: string): string {
  if (relationshipType === "caregiver") return "professional caregiver";
  return relationshipLabel ? `family member (${relationshipLabel.toLowerCase()})` : "family member";
}

export interface InvitationEmailContent {
  patientName: string;
  recipientName: string;
  relationshipType: string;
  relationshipLabel: string;
  inviteLink: string;
  expiryText: string | null;
}

export function buildInvitationEmailHtml(opts: InvitationEmailContent): string {
  const roleLabel = roleLabelFor(opts.relationshipType, opts.relationshipLabel);
  const safePatientName = escapeHtml(opts.patientName);
  const safeRecipientName = escapeHtml(opts.recipientName);
  const safeRoleLabel = escapeHtml(roleLabel);

  const accessExplanation = opts.relationshipType === "caregiver"
    ? `You'll only be able to see the specific medication and care information ${safePatientName} chooses to share with you — nothing more, and they can change or remove your access at any time.`
    : `You'll only be able to see the specific information ${safePatientName} chooses to share with you — nothing more, and they can change or remove your access at any time.`;

  const iosUrl = process.env.IOS_APP_STORE_URL?.trim();
  const androidUrl = process.env.ANDROID_PLAY_STORE_URL?.trim();
  const storeLinks = [
    iosUrl ? `<a href="${escapeHtml(iosUrl)}" style="color:#171717;">iPhone</a>` : "",
    androidUrl ? `<a href="${escapeHtml(androidUrl)}" style="color:#171717;">Android</a>` : "",
  ].filter(Boolean).join(" &nbsp;&middot;&nbsp; ");

  const installNote = storeLinks
    ? `Don't have the Medora app yet? Get it for ${storeLinks}, then open the link above again to accept.`
    : `Don't have the Medora app yet? Tapping "Accept Invitation" above will guide you through creating an account first — your role is already set from this invitation.`;

  const expiryNote = opts.expiryText
    ? `<p style="font-size:13px;color:#737373;margin:0 0 16px;">This invitation expires on ${escapeHtml(opts.expiryText)}.</p>`
    : "";

  const bodyHtml = `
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
  `;

  return renderEmailLayout({
    title: "You've been invited to Medora",
    previewText: `${opts.patientName} invited you to join Medora`,
    bodyHtml,
  });
}

export function buildInvitationEmailText(opts: InvitationEmailContent): string {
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
    plainTextFooter(),
  ].join("\n");
}

/** Sends via Resend, retrying once on failure. Returns whether it was delivered and whether it went out from the (test) shared sender — the caller is responsible for recording both on the invitation document. */
export async function sendInvitationViaResend(to: string, content: InvitationEmailContent): Promise<SendResult> {
  return sendEmailViaResend({
    to,
    subject: sanitizeLine(`${content.patientName} invited you to join Medora`),
    html: buildInvitationEmailHtml(content),
    text: buildInvitationEmailText(content),
    logContext: "invitation",
  });
}
