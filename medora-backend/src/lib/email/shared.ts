import "server-only";

/**
 * Shared branding, escaping, and delivery plumbing for every
 * transactional email medora-backend sends via Resend — pulled out of
 * invitationEmail.ts (the original, and until now only, email) so
 * every new template automatically matches its look and its
 * send/retry behavior instead of re-implementing both per template.
 */

export const SITE_URL = (process.env.SITE_URL?.trim() || "https://medoraapp.com").replace(/\/+$/, "");
export const SUPPORT_EMAIL = process.env.SUPPORT_EMAIL?.trim() || "medora.hello@gmail.com";

const DEFAULT_FROM = "Medora <onboarding@resend.dev>";

function fromEmailConfig(): string {
  return process.env.RESEND_FROM_EMAIL?.trim() || DEFAULT_FROM;
}

/** Guarantees the sender NAME "Medora" is present even if RESEND_FROM_EMAIL is a bare address. Reports whether this is still the unconfigured shared/test sender so callers can flag that distinctly. */
export function resolveFromAddress(): { address: string; isTestSender: boolean } {
  const configured = fromEmailConfig();
  if (!configured || configured === DEFAULT_FROM) {
    return { address: DEFAULT_FROM, isTestSender: true };
  }
  const hasDisplayName = /^[^<>]+<[^<>]+>$/.test(configured);
  return { address: hasDisplayName ? configured : `Medora <${configured}>`, isTestSender: false };
}

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
}

/** Strips control characters from values used in single-line contexts (subject, greeting). Defensive hygiene, not a real header-injection vector — delivery goes through Resend's JSON API, not raw SMTP. */
export function sanitizeLine(value: string): string {
  return value.replace(/[\r\n]+/g, " ").trim();
}

const FONT_STACK = "-apple-system,Helvetica,Arial,sans-serif";

/**
 * Wraps template-specific body markup (passed as `bodyHtml`, meant to
 * be the inner content of the white card — heading, paragraphs, any
 * CTA button) in the shared header/card/footer chrome every Medora
 * email uses: the logo badge, the cream page background, the rounded
 * white card, and a footer with copyright, support email, and links
 * to Privacy/Terms/Delete Account.
 *
 * `content="light"` deliberately opts the whole email OUT of client
 * "smart" dark-mode re-coloring rather than half-supporting it — this
 * template's colors aren't authored as dark-safe pairs, and letting
 * Gmail/Outlook auto-invert them produces worse, unpredictable
 * results than just forcing the light design everywhere.
 */
export function renderEmailLayout(opts: { title: string; previewText: string; bodyHtml: string }): string {
  const year = new Date().getFullYear();

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<meta name="color-scheme" content="light" />
<title>${escapeHtml(opts.title)}</title>
<style>
  @media only screen and (max-width: 480px) {
    .medora-container { width: 100% !important; padding: 24px 20px !important; }
    .medora-card { padding: 24px 20px !important; }
  }
</style>
</head>
<body style="margin:0;padding:0;background-color:#F5F5F3;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">${escapeHtml(opts.previewText)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#F5F5F3;">
    <tr>
      <td align="center" style="padding:32px 16px;">
        <table role="presentation" width="600" class="medora-container" cellpadding="0" cellspacing="0" style="width:600px;max-width:100%;">
          <tr>
            <td style="padding-bottom:24px;text-align:center;">
              <span style="display:inline-block;width:40px;height:40px;line-height:40px;border-radius:12px;background:#171717;color:#ffffff;font-size:18px;font-weight:700;font-family:${FONT_STACK};">M</span>
              <div style="margin-top:8px;font-size:15px;font-weight:700;color:#171717;font-family:${FONT_STACK};letter-spacing:0.3px;">MEDORA</div>
            </td>
          </tr>
          <tr>
            <td class="medora-card" style="background:#ffffff;border-radius:20px;padding:36px 32px;font-family:${FONT_STACK};color:#171717;">
              ${opts.bodyHtml}
            </td>
          </tr>
          <tr>
            <td style="padding:24px 8px 4px;text-align:center;font-family:${FONT_STACK};font-size:12px;color:#a3a3a3;">
              Medora &middot; Medication &amp; care, shared safely
            </td>
          </tr>
          <tr>
            <td style="padding:0 8px 8px;text-align:center;font-family:${FONT_STACK};font-size:12px;">
              <a href="${SITE_URL}/privacy" style="color:#a3a3a3;text-decoration:underline;">Privacy</a>
              <span style="color:#d4d4d4;"> &middot; </span>
              <a href="${SITE_URL}/terms" style="color:#a3a3a3;text-decoration:underline;">Terms</a>
              <span style="color:#d4d4d4;"> &middot; </span>
              <a href="${SITE_URL}/delete-account" style="color:#a3a3a3;text-decoration:underline;">Delete Account</a>
            </td>
          </tr>
          <tr>
            <td style="padding:0 8px 24px;text-align:center;font-family:${FONT_STACK};font-size:12px;color:#a3a3a3;">
              &copy; ${year} Medora. Questions? <a href="mailto:${SUPPORT_EMAIL}" style="color:#a3a3a3;">${SUPPORT_EMAIL}</a>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/** The plaintext-fallback mirror of renderEmailLayout's footer — appended to every buildXEmailText() function's own body lines. */
export function plainTextFooter(): string {
  const year = new Date().getFullYear();
  return [
    "",
    "— Medora",
    "Medication & care, shared safely",
    "",
    `Privacy: ${SITE_URL}/privacy`,
    `Terms: ${SITE_URL}/terms`,
    `Delete account: ${SITE_URL}/delete-account`,
    "",
    `© ${year} Medora. Questions? ${SUPPORT_EMAIL}`,
  ].join("\n");
}

export interface SendResult {
  sent: boolean;
  isTestSender: boolean;
}

/**
 * Sends one email via Resend's HTTP API, retrying once on failure
 * (network error or non-2xx response) after a short delay. Shared by
 * every email sender in this directory so retry/timeout/logging
 * behavior can't drift between templates. Never throws — a delivery
 * failure is reported via the return value, not an exception, so a
 * failed email never takes down the request that triggered it.
 */
export async function sendEmailViaResend(opts: {
  to: string;
  subject: string;
  html: string;
  text: string;
  /** Included in log lines so a failure in the logs says *which* email flow broke, not just "Resend failed". */
  logContext: string;
}): Promise<SendResult> {
  const apiKey = process.env.RESEND_API_KEY;
  const { address: from, isTestSender } = resolveFromAddress();

  if (!apiKey) {
    console.error(
      `[medora] RESEND_API_KEY is not configured on medora-backend — cannot send ${opts.logContext} email. ` +
        "Set it as a server-side environment variable (never NEXT_PUBLIC_*/EXPO_PUBLIC_*)."
    );
    return { sent: false, isTestSender };
  }

  if (isTestSender) {
    console.warn(
      `⚠ PRODUCTION WARNING: sending ${opts.logContext} email from Resend's shared test sender (onboarding@resend.dev) ` +
        "because RESEND_FROM_EMAIL is not configured. Fine for testing, not for real launch — " +
        "set RESEND_FROM_EMAIL to a verified sender on your own domain."
    );
  }

  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from, to: [opts.to], subject: opts.subject, html: opts.html, text: opts.text }),
      });
      if (res.ok) return { sent: true, isTestSender };
      console.error(`[medora] Resend API returned ${res.status} for ${opts.logContext} email on attempt ${attempt}`, await res.text().catch(() => ""));
    } catch (err) {
      console.error(`[medora] Failed to reach Resend for ${opts.logContext} email on attempt ${attempt}`, err);
    }
    if (attempt === 1) await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  return { sent: false, isTestSender };
}
