import { NextRequest, NextResponse } from "next/server";
import { verifyRequest, UnauthorizedError } from "@/lib/auth/verifyRequest";
import { getAdminFirestore } from "@/lib/firebaseAdmin";
import { corsHeaders, corsPreflight } from "@/lib/cors";
import { sendWelcomeEmail } from "@/lib/email/welcomeEmail";

export const runtime = "nodejs";

export async function OPTIONS(request: NextRequest) {
  return corsPreflight(request);
}

/**
 * POST /api/account/welcome
 * Authorization: Bearer <Firebase ID token>
 *
 * Called once by the client right after a successful sign-up (see
 * medora-web's register-form.tsx) to send the welcome email. The
 * recipient comes ONLY from the verified ID token, never the request
 * body — same rule as every other authenticated route here.
 *
 * Idempotent via `welcomeEmailStatus` on the user's own Firestore
 * doc: a retried/duplicate client call (double-click, flaky network
 * causing a retry) is a no-op rather than a second email. There's no
 * separate "already verified this is a brand-new account" check —
 * signUpWithEmail always calls this right after createUserProfile, so
 * the only way this route is ever reached twice for one account is a
 * retried call, which the status field already covers.
 *
 * The check-and-claim happens inside a transaction, not a plain
 * get()-then-set(): two near-simultaneous calls (e.g. a slow network
 * causing the client to retry before the first response lands) could
 * otherwise both read welcomeEmailStatus as unset and both send. The
 * actual Resend call happens outside the transaction, since a slow
 * network call has no place inside one.
 */
export async function POST(request: NextRequest) {
  const headers = corsHeaders(request.headers.get("origin"));

  try {
    const caller = await verifyRequest(request);
    if (!caller.email) {
      return NextResponse.json({ error: "This account has no email address." }, { status: 400, headers });
    }

    const db = getAdminFirestore();
    const userRef = db.doc(`users/${caller.uid}`);

    const claim = await db.runTransaction(async (tx) => {
      const snap = await tx.get(userRef);
      const data = snap.data();
      if (data?.welcomeEmailStatus) {
        return { alreadyAttempted: true as const, emailStatus: data.welcomeEmailStatus as string };
      }
      tx.set(userRef, { welcomeEmailStatus: "sending" }, { merge: true });
      return { alreadyAttempted: false as const, displayName: (data?.displayName as string | undefined) ?? null };
    });

    if (claim.alreadyAttempted) {
      return NextResponse.json({ ok: true, skipped: "already-attempted", emailStatus: claim.emailStatus }, { headers });
    }

    const { sent, isTestSender } = await sendWelcomeEmail(caller.email, claim.displayName);
    const emailStatus = sent ? (isTestSender ? "sent_test_sender" : "sent") : "failed";

    await userRef.set({ welcomeEmailStatus: emailStatus, welcomeEmailAttemptedAt: new Date().toISOString() }, { merge: true });

    return NextResponse.json({ ok: sent, emailStatus }, { headers });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401, headers });
    }
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500, headers });
  }
}
