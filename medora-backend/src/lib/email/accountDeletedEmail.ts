import "server-only";
import { escapeHtml, sanitizeLine, sendEmailViaResend, renderEmailLayout, plainTextFooter, type SendResult } from "./shared";

/**
 * Final confirmation sent AFTER /api/account/delete has already
 * removed the Firestore data and the Firebase Auth user — this is
 * the last thing that ever references the deleted account, so it
 * carries no links back into the (now nonexistent) account and no
 * personal data beyond the display name, which only appears in the
 * greeting.
 */
export function buildAccountDeletedEmailHtml(displayName: string | null): string {
  const safeName = displayName ? escapeHtml(displayName) : null;

  const bodyHtml = `
    <h1 style="margin:0 0 16px;font-size:21px;line-height:1.3;font-weight:700;">Your account has been deleted</h1>
    <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#404040;">
      ${safeName ? `Hi ${safeName},` : "Hi,"}
    </p>
    <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#404040;">
      Your Medora account and all associated data — prescriptions, medication history, reminders, appointments,
      wellness history, and caregiver connections — have been permanently deleted, as requested.
    </p>
    <p style="margin:0 0 24px;font-size:15px;line-height:1.6;color:#404040;">
      This action can't be undone. If you'd like to use Medora again in the future, you're welcome to create a new account at any time.
    </p>
    <hr style="border:none;border-top:1px solid #e5e5e5;margin:28px 0;" />
    <p style="margin:0;font-size:12px;line-height:1.6;color:#a3a3a3;">
      If you didn't request this deletion, please contact us immediately — someone else may have had access to your account.
      This is the last email you'll receive from Medora about this account.
    </p>
  `;

  return renderEmailLayout({
    title: "Your Medora account has been deleted",
    previewText: "Your Medora account and associated data have been permanently removed.",
    bodyHtml,
  });
}

export function buildAccountDeletedEmailText(displayName: string | null): string {
  return [
    "Your account has been deleted.",
    "",
    displayName ? `Hi ${displayName},` : "Hi,",
    "",
    "Your Medora account and all associated data — prescriptions, medication history, reminders, appointments, wellness history, and caregiver connections — have been permanently deleted, as requested.",
    "",
    "This action can't be undone. If you'd like to use Medora again in the future, you're welcome to create a new account at any time.",
    "",
    "If you didn't request this deletion, please contact us immediately — someone else may have had access to your account. This is the last email you'll receive from Medora about this account.",
    plainTextFooter(),
  ].join("\n");
}

export async function sendAccountDeletedConfirmation(to: string, displayName: string | null): Promise<SendResult> {
  return sendEmailViaResend({
    to,
    subject: sanitizeLine("Your Medora account has been deleted"),
    html: buildAccountDeletedEmailHtml(displayName),
    text: buildAccountDeletedEmailText(displayName),
    logContext: "account deletion confirmation",
  });
}
