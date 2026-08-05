import "server-only";

/**
 * The developer/reviewer account whitelist — accounts on this list can
 * freely switch their OWN role between patient/family_member/caregiver
 * (see /api/developer/role) to test or review every role's experience
 * without creating three separate accounts. This is the ONLY thing
 * that lets a role change after it's first set: firestore.rules'
 * roleIsImmutable() deliberately blocks a client from ever rewriting
 * its own `role` field directly, specifically to prevent
 * self-escalation — this whitelist is a narrow, server-verified,
 * audited exception to that rule, never a relaxation of it. The
 * Firestore rule itself is untouched.
 *
 * Not a secret: an email address isn't a credential (the account's
 * actual password is never stored anywhere in this repo — see
 * .env.local.example). Shipping the starting whitelist member in
 * source is what "maintain a developer email whitelist" means
 * concretely; DEVELOPER_EMAILS lets you add more without a redeploy.
 */
const DEFAULT_DEVELOPER_EMAILS = ["akshaj.panjnani@gmail.com"];

function extraDeveloperEmailsFromEnv(): string[] {
  return (process.env.DEVELOPER_EMAILS ?? "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
}

function developerEmailSet(): Set<string> {
  return new Set([...DEFAULT_DEVELOPER_EMAILS.map((email) => email.toLowerCase()), ...extraDeveloperEmailsFromEnv()]);
}

/**
 * Whether `email` is on the developer/reviewer whitelist. Always call
 * this with the EMAIL FROM A VERIFIED FIREBASE ID TOKEN
 * (verifyRequest()'s return value) — never a client-supplied value —
 * this function has no way to know the difference, and trusting an
 * unverified email here would let anyone claim to be a developer.
 */
export function isDeveloperEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return developerEmailSet().has(email.trim().toLowerCase());
}

/** The only roles a developer account may switch itself into — kept in one place so the route validating requests and any future caller agree on exactly this set. */
export const DEVELOPER_SWITCHABLE_ROLES = ["patient", "family_member", "caregiver"] as const;
export type DeveloperSwitchableRole = (typeof DEVELOPER_SWITCHABLE_ROLES)[number];

export function isDeveloperSwitchableRole(value: unknown): value is DeveloperSwitchableRole {
  return typeof value === "string" && (DEVELOPER_SWITCHABLE_ROLES as readonly string[]).includes(value);
}
