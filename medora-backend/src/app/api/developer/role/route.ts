import { NextRequest, NextResponse } from "next/server";
import { verifyRequest, UnauthorizedError } from "@/lib/auth/verifyRequest";
import { getAdminFirestore } from "@/lib/firebaseAdmin";
import { isDeveloperEmail, isDeveloperSwitchableRole } from "@/lib/developerAccounts";

// firebase-admin needs the Node.js runtime, not Edge.
export const runtime = "nodejs";

/**
 * GET /api/developer/role
 * Authorization: Bearer <Firebase ID token>
 * -> { isDeveloper: boolean }
 *
 * Whether the SIGNED-IN caller is on the developer/reviewer whitelist
 * — the mobile app calls this to decide whether to render the
 * Developer Tools panel / Reviewer Mode entry point at all. This is a
 * UX convenience only, not the security boundary: even if a client
 * somehow rendered that UI for a non-whitelisted account, POST below
 * independently re-verifies the same whitelist before touching
 * anything. The caller's email comes ONLY from the verified ID token.
 */
export async function GET(request: NextRequest) {
  let caller;
  try {
    caller = await verifyRequest(request);
  } catch (err) {
    if (err instanceof UnauthorizedError) return NextResponse.json({ error: err.message }, { status: 401 });
    throw err;
  }

  return NextResponse.json({ isDeveloper: isDeveloperEmail(caller.email) });
}

/**
 * POST /api/developer/role
 * body: { role: "patient" | "family_member" | "caregiver" }
 * Authorization: Bearer <Firebase ID token>
 *
 * Lets a whitelisted developer/reviewer account switch its OWN role
 * after it's already been set once — something firestore.rules
 * deliberately forbids any client from doing directly (see
 * roleIsImmutable() in firestore.rules: a role is chosen once, at
 * onboarding, and is never client-writable again, specifically to
 * block self-escalation). That rule is NOT relaxed or bypassed for
 * everyone; this route is the one narrow, server-verified exception,
 * gated on:
 *   1. A cryptographically verified Firebase ID token (never a
 *      client-supplied uid/email).
 *   2. That token's real email being on the developer whitelist
 *      (lib/developerAccounts.ts) — checked fresh on every call, not
 *      cached or trusted from anything the client sent.
 *   3. The requested role being exactly one of the three real account
 *      roles — nothing else is writable through this endpoint.
 * Only then does it use the Admin SDK (which bypasses security rules
 * by design, same as every other privileged write in this codebase —
 * see /api/invitations/accept) to update just the `role` field.
 * Nothing else on the account is touched: medicines, prescriptions,
 * appointments, caregiver relationships, and onboarding-completion
 * flags all survive a role switch untouched, so a developer can flip
 * between roles and back without losing anything or re-triggering
 * onboarding.
 */
export async function POST(request: NextRequest) {
  let caller;
  try {
    caller = await verifyRequest(request);
  } catch (err) {
    if (err instanceof UnauthorizedError) return NextResponse.json({ error: err.message }, { status: 401 });
    throw err;
  }

  if (!isDeveloperEmail(caller.email)) {
    return NextResponse.json({ error: "This account is not authorized to switch roles." }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  const role = body?.role;
  if (!isDeveloperSwitchableRole(role)) {
    return NextResponse.json(
      { error: "role must be one of: patient, family_member, caregiver." },
      { status: 400 }
    );
  }

  try {
    await getAdminFirestore().doc(`users/${caller.uid}`).set({ role }, { merge: true });
    return NextResponse.json({ ok: true, role });
  } catch (err) {
    console.error("[medora] /api/developer/role failed to switch role", err);
    return NextResponse.json({ error: "Could not switch role. Please try again." }, { status: 500 });
  }
}
