import "server-only";
import { escapeHtml, sanitizeLine, sendEmailViaResend, renderEmailLayout, plainTextFooter, SITE_URL, type SendResult } from "./shared";

/** Sent once, right after a new account is created — see /api/account/welcome/route.ts for the idempotency guard that keeps a retried client call from double-sending. */
export function buildWelcomeEmailHtml(displayName: string | null): string {
  const safeName = displayName ? escapeHtml(displayName) : null;

  const bodyHtml = `
    <h1 style="margin:0 0 16px;font-size:21px;line-height:1.3;font-weight:700;">Welcome to Medora</h1>
    <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#404040;">
      ${safeName ? `Hi ${safeName},` : "Hi,"}
    </p>
    <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#404040;">
      Your account is ready. Medora helps you keep track of medications, prescriptions, and care — with
      AI-assisted scanning, gentle reminders, and a wellness companion built for real life.
    </p>
    <p style="margin:0 0 24px;font-size:15px;line-height:1.6;color:#404040;">
      One account works everywhere — sign in with these same details on the Medora app or on medoraapp.com.
    </p>
    <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 8px;">
      <tr>
        <td align="center" style="border-radius:999px;background:#171717;">
          <a href="${SITE_URL}/account" style="display:inline-block;padding:14px 32px;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:999px;font-family:-apple-system,Helvetica,Arial,sans-serif;">
            Go to your account
          </a>
        </td>
      </tr>
    </table>
    <hr style="border:none;border-top:1px solid #e5e5e5;margin:28px 0;" />
    <p style="margin:0;font-size:12px;line-height:1.6;color:#a3a3a3;">
      You're receiving this because an account was just created with this email address on Medora.
      If that wasn't you, contact us and we'll help sort it out.
    </p>
  `;

  return renderEmailLayout({
    title: "Welcome to Medora",
    previewText: "Your Medora account is ready.",
    bodyHtml,
  });
}

export function buildWelcomeEmailText(displayName: string | null): string {
  return [
    "Welcome to Medora.",
    "",
    displayName ? `Hi ${displayName},` : "Hi,",
    "",
    "Your account is ready. Medora helps you keep track of medications, prescriptions, and care — with AI-assisted scanning, gentle reminders, and a wellness companion built for real life.",
    "",
    "One account works everywhere — sign in with these same details on the Medora app or on medoraapp.com.",
    "",
    `Go to your account: ${SITE_URL}/account`,
    "",
    "You're receiving this because an account was just created with this email address on Medora. If that wasn't you, contact us and we'll help sort it out.",
    plainTextFooter(),
  ].join("\n");
}

export async function sendWelcomeEmail(to: string, displayName: string | null): Promise<SendResult> {
  return sendEmailViaResend({
    to,
    subject: sanitizeLine("Welcome to Medora"),
    html: buildWelcomeEmailHtml(displayName),
    text: buildWelcomeEmailText(displayName),
    logContext: "welcome",
  });
}
