import "server-only";

/** Migrated from medora-mobile/firebase-functions/src/expoPush.ts — same Expo push HTTP API call, no SDK dependency needed. */
const EXPO_PUSH_API = "https://exp.host/--/api/v2/push/send";

export async function sendExpoPush(
  token: string,
  title: string,
  body: string,
  data?: Record<string, unknown>
): Promise<void> {
  try {
    await fetch(EXPO_PUSH_API, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ to: token, title, body, sound: "default", data }),
    });
  } catch (err) {
    console.error("[medora] Failed to send Expo push", err);
  }
}
