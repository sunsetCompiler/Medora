import "server-only";
import { sanitizeLine, sendEmailViaResend, renderEmailLayout, plainTextFooter, SITE_URL, type SendResult } from "./shared";

/** Confirms a medora-web "Get Early Access" signup — sent once, only on first-time signup (see /api/waitlist/route.ts's existing.exists check), never on a repeat submission from the same address. */
export function buildWaitlistEmailHtml(): string {
  const bodyHtml = `
    <h1 style="margin:0 0 16px;font-size:21px;line-height:1.3;font-weight:700;">You're on the list</h1>
    <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#404040;">
      Thanks for your interest in Medora — you're officially on the early access waitlist.
    </p>
    <p style="margin:0 0 24px;font-size:15px;line-height:1.6;color:#404040;">
      We'll email you the moment Medora is ready to launch. No spam in the meantime — just this one confirmation.
    </p>
    <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 8px;">
      <tr>
        <td align="center" style="border-radius:999px;background:#171717;">
          <a href="${SITE_URL}" style="display:inline-block;padding:14px 32px;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:999px;font-family:-apple-system,Helvetica,Arial,sans-serif;">
            Visit Medora
          </a>
        </td>
      </tr>
    </table>
    <hr style="border:none;border-top:1px solid #e5e5e5;margin:28px 0;" />
    <p style="margin:0;font-size:12px;line-height:1.6;color:#a3a3a3;">
      You're receiving this because this email address was submitted on medoraapp.com's early access form.
      If that wasn't you, you can safely ignore this — no account was created.
    </p>
  `;

  return renderEmailLayout({
    title: "You're on the Medora waitlist",
    previewText: "You're on the list — we'll email you the moment Medora launches.",
    bodyHtml,
  });
}

export function buildWaitlistEmailText(): string {
  return [
    "You're on the list.",
    "",
    "Thanks for your interest in Medora — you're officially on the early access waitlist.",
    "We'll email you the moment Medora is ready to launch. No spam in the meantime — just this one confirmation.",
    "",
    `Visit Medora: ${SITE_URL}`,
    "",
    "You're receiving this because this email address was submitted on medoraapp.com's early access form. If that wasn't you, you can safely ignore this — no account was created.",
    plainTextFooter(),
  ].join("\n");
}

export async function sendWaitlistConfirmation(to: string): Promise<SendResult> {
  return sendEmailViaResend({
    to,
    subject: sanitizeLine("You're on the Medora waitlist"),
    html: buildWaitlistEmailHtml(),
    text: buildWaitlistEmailText(),
    logContext: "waitlist confirmation",
  });
}
