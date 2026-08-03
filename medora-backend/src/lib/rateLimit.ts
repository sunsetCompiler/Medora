import "server-only";
import { getAdminFirestore } from "@/lib/firebaseAdmin";

/**
 * Per-user, per-route fixed-window rate limiter backed by Firestore.
 *
 * Why Firestore and not an in-memory counter: this app is deployed as
 * Next.js serverless functions (see netlify.toml) — each invocation can
 * land on a fresh container with no shared memory, so an in-process
 * counter would silently reset on every cold start and never actually
 * bound anything in production. Firestore is already the source of
 * truth for everything else in this codebase and needs no new paid
 * service (matches the Spark-plan constraint documented in
 * firebase-functions/DEPRECATED.md).
 *
 * Self-cleaning by design: exactly one document per (uid, routeKey) pair,
 * reused and reset every window rather than accumulating a new document
 * per request or per time-bucket — no cleanup job or Firestore TTL policy
 * needed. Uses the same atomic-claim-via-transaction pattern already
 * established for missedDoseAlerts idempotency
 * (medora-backend/src/app/api/cron/missed-dose-check/route.ts).
 *
 * This bounds *cost/abuse*, not correctness — a request that's rejected
 * here is always safe to simply reject with 429; there's no data
 * mutation happening in this check itself.
 */

export interface RateLimitDecision {
  allowed: boolean;
  /** Seconds until the caller may retry, only meaningful when !allowed. */
  retryAfterSeconds: number;
  /** What to persist for this window — same shape whether allowed or not, so the transaction wrapper never has to branch on this. */
  nextState: { windowStart: number; count: number };
}

/**
 * Pure decision logic, no Firestore dependency — kept separate so it can
 * be unit-tested directly (see rateLimit.test.ts), matching this
 * codebase's existing pattern of extracting pure scheduling logic away
 * from its Firestore-transaction wrapper (compare
 * lib/scheduling/missedDose.ts + missedDose.test.ts).
 */
export function decideRateLimit(
  now: number,
  current: { windowStart: number; count: number } | undefined,
  maxRequests: number,
  windowMs: number
): RateLimitDecision {
  // No prior document (first request ever for this uid+route) is its own
  // case, handled directly — NOT by defaulting windowStart to 0 and
  // falling through to the "has the window elapsed" check below. That
  // defaulting was tried and is a real bug: `now - 0 > windowMs` is only
  // true once `now` (an absolute epoch-ms timestamp, always in the
  // trillions in production) exceeds windowMs, which is true for every
  // realistic timestamp — but the mere fact that a smaller `windowMs`
  // could ever make that comparison come out differently for a value
  // that ISN'T actually testing "time since epoch 0" was the tell. A
  // unit test using small, human-readable numbers (rather than a real
  // Date.now()) caught it immediately; production timestamps just
  // happened to mask it.
  if (!current) {
    return { allowed: true, retryAfterSeconds: 0, nextState: { windowStart: now, count: 1 } };
  }

  const { windowStart, count } = current;

  if (now - windowStart > windowMs) {
    // Window has elapsed — start a fresh one.
    return { allowed: true, retryAfterSeconds: 0, nextState: { windowStart: now, count: 1 } };
  }

  if (count >= maxRequests) {
    const retryAfterSeconds = Math.max(Math.ceil((windowStart + windowMs - now) / 1000), 1);
    return { allowed: false, retryAfterSeconds, nextState: { windowStart, count } };
  }

  return { allowed: true, retryAfterSeconds: 0, nextState: { windowStart, count: count + 1 } };
}

export async function checkRateLimit(
  uid: string,
  routeKey: string,
  maxRequests: number,
  windowMs: number
): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
  const db = getAdminFirestore();
  const ref = db.collection("rateLimits").doc(`${uid}_${routeKey}`);

  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const data = snap.exists ? (snap.data() as { windowStart?: number; count?: number }) : undefined;
    const current =
      data?.windowStart !== undefined && data?.count !== undefined
        ? { windowStart: data.windowStart, count: data.count }
        : undefined;
    const decision = decideRateLimit(Date.now(), current, maxRequests, windowMs);
    tx.set(ref, decision.nextState);
    return { allowed: decision.allowed, retryAfterSeconds: decision.retryAfterSeconds };
  });
}
