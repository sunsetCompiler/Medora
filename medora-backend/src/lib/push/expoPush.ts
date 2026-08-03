import "server-only";

/** Migrated from medora-mobile/firebase-functions/src/expoPush.ts — same Expo push HTTP API call, no SDK dependency needed. */
const EXPO_PUSH_API = "https://exp.host/--/api/v2/push/send";

/**
 * Best-effort, but not zero-effort: retries once after a transient
 * failure (network blip, a momentary 5xx from Expo's push service)
 * before giving up, same one-retry policy already used for Resend
 * email sends. Every call site treats this as fire-and-forget — a
 * caregiver missing a single "invitation accepted" push isn't worth
 * failing the request that triggered it — but silently eating a
 * failure that a single retry would have recovered from is exactly
 * the kind of thing that makes "notifications are flaky" a systemic
 * complaint instead of a rare one.
 */
export async function sendExpoPush(
  token: string,
  title: string,
  body: string,
  data?: Record<string, unknown>
): Promise<boolean> {
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const res = await fetch(EXPO_PUSH_API, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ to: token, title, body, sound: "default", data }),
      });
      if (res.ok) return true;
      console.error(`[medora] Expo push API returned ${res.status} on attempt ${attempt}`);
    } catch (err) {
      console.error(`[medora] Failed to reach Expo push API on attempt ${attempt}`, err);
    }
    if (attempt === 1) await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  return false;
}
