import "server-only";

/**
 * Invitation email template + Resend delivery — migrated from the
 * (now-unused-in-production) Firebase Cloud Function
 * medora-mobile/firebase-functions/src/invitationEmail.ts. The
 * template, escaping, plain-text fallback, expiry copy, and
 * production-sender enforcement are preserved exactly; only the
 * runtime (Next.js route handler instead of a Firestore trigger) and
 * config source (process.env instead of firebase-functions/params)
 * changed.
 */

const DEFAULT_FROM = "Medora <onboarding@resend.dev>";

function fromEmailConfig(): string {
  return process.env.RESEND_FROM_EMAIL?.trim() || DEFAULT_FROM;
}

/** Guarantees the sender NAME "Medora" is present even if RESEND_FROM_EMAIL is a bare address. Reports whether this is still the unconfigured shared/test sender so callers can flag that distinctly. */
function resolveFromAddress(): { address: string; isTestSender: boolean } {
  const configured = fromEmailConfig();
  if (!configured || configured === DEFAULT_FROM) {
    return { address: DEFAULT_FROM, isTestSender: true };
  }
  const hasDisplayName = /^[^<>]+<[^<>]+>$/.test(configured);
  return { address: hasDisplayName ? configured : `Medora <${configured}>`, isTestSender: false };
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
}

/** Strips control characters from values used in single-line contexts (subject, greeting). Defensive hygiene, not a real header-injection vector — delivery goes through Resend's JSON API, not raw SMTP. */
export function sanitizeLine(value: string): string {
  return value.replace(/[\r\n]+/g, " ").trim();
}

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
    "",
    "— Medora",
  ].join("\n");
}

/** Sends via Resend, retrying once on failure. Returns whether it was delivered and whether it went out from the (test) shared sender — the caller is responsible for recording both on the invitation document. */
export async function sendInvitationViaResend(
  to: string,
  content: InvitationEmailContent
): Promise<{ sent: boolean; isTestSender: boolean }> {
  const apiKey = process.env.RESEND_API_KEY;
  const { address: from, isTestSender } = resolveFromAddress();

  if (!apiKey) {
    console.error(
      "[medora] RESEND_API_KEY is not configured on medora-backend — cannot send invitation email. " +
        "Set it as a server-side environment variable (never NEXT_PUBLIC_*/EXPO_PUBLIC_*)."
    );
    return { sent: false, isTestSender };
  }

  if (isTestSender) {
    console.warn(
      "⚠ PRODUCTION WARNING: sending invitation email from Resend's shared test sender (onboarding@resend.dev) " +
        "because RESEND_FROM_EMAIL is not configured. Fine for testing, not for real launch — " +
        "set RESEND_FROM_EMAIL to a verified sender on your own domain."
    );
  }

  const subject = sanitizeLine(`${content.patientName} invited you to join Medora`);
  const html = buildInvitationEmailHtml(content);
  const text = buildInvitationEmailText(content);

  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from, to: [to], subject, html, text }),
      });
      if (res.ok) return { sent: true, isTestSender };
      console.error(`[medora] Resend API returned ${res.status} on attempt ${attempt}`, await res.text().catch(() => ""));
    } catch (err) {
      console.error(`[medora] Failed to reach Resend on attempt ${attempt}`, err);
    }
    if (attempt === 1) await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  return { sent: false, isTestSender };
}
