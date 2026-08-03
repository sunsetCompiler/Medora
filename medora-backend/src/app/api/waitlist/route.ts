import { NextRequest, NextResponse } from "next/server";
import { getAdminFirestore } from "@/lib/firebaseAdmin";
import { corsHeaders, corsPreflight } from "@/lib/cors";
import { sendWaitlistConfirmation } from "@/lib/email/waitlistEmail";

export const runtime = "nodejs";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function OPTIONS(request: NextRequest) {
  return corsPreflight(request);
}

/**
 * POST /api/waitlist
 * body: { email: string }
 *
 * Public, unauthenticated — this is the medora-web "Get Early Access"
 * form. The doc ID is the normalized email itself, so a repeat
 * submission just refreshes `lastSubmittedAt` instead of creating a
 * duplicate entry.
 */
export async function POST(request: NextRequest) {
  const headers = corsHeaders(request.headers.get("origin"));

  try {
    const body = await request.json().catch(() => null);
    const rawEmail = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";

    if (!rawEmail || rawEmail.length > 254 || !EMAIL_RE.test(rawEmail)) {
      return NextResponse.json({ error: "Enter a valid email address." }, { status: 400, headers });
    }

    const db = getAdminFirestore();
    const ref = db.doc(`waitlist/${encodeURIComponent(rawEmail)}`);

    // A transaction (not a plain read-then-write) closes a real race:
    // two near-simultaneous submissions of the same brand-new address
    // — a double-click, or a flaky network causing the browser to
    // retry the fetch — could otherwise both read "doesn't exist yet"
    // before either write lands, and both go on to send a confirmation
    // email. Firestore serializes conflicting transactions instead:
    // only one can ever observe "doesn't exist" and win the create.
    const isFirstSubmission = await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const firstTime = !snap.exists;
      tx.set(
        ref,
        {
          email: rawEmail,
          source: "medora-web",
          lastSubmittedAt: new Date().toISOString(),
          ...(firstTime ? { createdAt: new Date().toISOString() } : {}),
        },
        { merge: true }
      );
      return firstTime;
    });

    // Confirmation email only on the first-ever submission from this
    // address, and sent outside the transaction (Firestore may retry
    // a transaction function on contention, which must never retrigger
    // a network side effect like an email send). A repeat signup (e.g.
    // someone re-submitting the form) must never re-send it. A
    // delivery failure here is logged by sendWaitlistConfirmation
    // itself and never turns into a 500: the person is still on the
    // waitlist either way, which is the part that actually matters.
    if (isFirstSubmission) {
      const { sent, isTestSender } = await sendWaitlistConfirmation(rawEmail);
      await ref.set(
        { confirmationEmailStatus: sent ? (isTestSender ? "sent_test_sender" : "sent") : "failed" },
        { merge: true }
      );
    }

    return NextResponse.json({ ok: true }, { headers });
  } catch {
    // A browser fetch() drops any response missing CORS headers before JS
    // ever sees a status code, surfacing as an opaque "Failed to fetch" —
    // so an unexpected failure here still needs `headers` attached, or the
    // waitlist form's error UI never gets a chance to render.
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500, headers });
  }
}
