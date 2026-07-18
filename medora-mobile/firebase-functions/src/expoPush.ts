import * as logger from "firebase-functions/logger";

export const EXPO_PUSH_API = "https://exp.host/--/api/v2/push/send";

export async function sendExpoPush(token: string, title: string, body: string, data?: Record<string, unknown>): Promise<void> {
  try {
    await fetch(EXPO_PUSH_API, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ to: token, title, body, sound: "default", data }),
    });
  } catch (err) {
    logger.error("Failed to send Expo push", err);
  }
}
