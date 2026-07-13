import * as Notifications from "expo-notifications";
import Constants from "expo-constants";
import { updateUserProfileFields } from "@/lib/firebase/firestore";

/**
 * Registers this device for Expo push notifications and stores the
 * token on the user's own profile — this is the real, necessary
 * client-side half of caregiver push alerts (Priority 10). The other
 * half is server-side: a Cloud Function that reads a care recipient's
 * caregivers' stored tokens and calls Expo's push API when a relevant
 * event happens (missed dose, etc.) — see
 * firebase-functions/src/index.ts in this delivery, and the "Manual
 * setup required" notes for what deploying it actually takes.
 *
 * Requires the Expo project to be linked to an EAS project (`eas
 * init`) for getExpoPushTokenAsync to return a real, usable token in a
 * production build — this call fails gracefully (returns null,
 * doesn't throw) if that hasn't been done yet, so the rest of the app
 * is never blocked on it.
 */
export async function registerPushToken(uid: string): Promise<string | null> {
  try {
    const { status } = await Notifications.getPermissionsAsync();
    if (status !== "granted") return null;

    const projectId = Constants.expoConfig?.extra?.eas?.projectId as string | undefined;
    if (!projectId) return null; // EAS project not linked yet — see module doc above.

    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    await updateUserProfileFields(uid, { pushToken: token });
    return token;
  } catch {
    return null;
  }
}
