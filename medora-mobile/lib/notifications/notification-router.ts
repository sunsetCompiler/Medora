import * as Notifications from "expo-notifications";
import { Linking } from "react-native";
import { router } from "expo-router";
import { useAuthStore } from "@/lib/stores/auth-store";
import {
  destinationForNotificationData,
  type NotificationDestination,
} from "./notification-destinations";

/**
 * The single, centralized notification-tap handler for the whole app —
 * the one place that decides where a tapped notification takes the
 * user. It replaces the previous split of one handler per notification
 * type (medicine reminders, appointment reminders), which meant a
 * relationship-event push (backend's /api/notifications/relationship-
 * event, carrying `data.screen`) matched no handler's payload shape
 * and fell through to the medicine handler's catch-all — dumping the
 * user on the Reminders screen instead of the destination the
 * notification actually named.
 *
 * The routing decision itself lives in the dependency-free
 * notification-destinations.ts so it can be unit-tested; this module
 * only wires that decision to expo-notifications and expo-router.
 */
function performNavigation(destination: NotificationDestination): void {
  switch (destination.kind) {
    case "screen":
      router.push(destination.route);
      break;
    case "medicine":
      router.push({ pathname: "/medicine/[id]", params: { id: destination.id } });
      break;
    case "grouped-medicines":
      // Legacy behavior: a grouped (multiple-medicine) reminder has no
      // single medicine to open, so it goes to the Reminders screen.
      router.push("/notifications");
      break;
    case "meeting-link":
      Linking.openURL(destination.url).catch(() => {});
      break;
    case "home":
      // Genuinely unknown payload — the app's neutral destination
      // (the (tabs) root), never an arbitrary screen like Reminders.
      router.push("/(tabs)");
      break;
  }
}

/** Handles one notification response (foreground tap or cold-start launch). */
export function handleNotificationResponse(response: Notifications.NotificationResponse): void {
  // Only honor a notification tap for a signed-in user — a stale
  // response arriving while the app is still booting (before auth
  // resolves) would otherwise yank an unsigned-in user into a screen
  // that needs a session and fight the bootstrap redirect.
  if (!useAuthStore.getState().user) return;

  const data = response.notification.request.content.data as Record<string, unknown> | undefined;
  performNavigation(destinationForNotificationData(data));
}

/**
 * Wires the centralized tap handler to expo-notifications: the
 * foreground listener AND the cold-start response (a notification tap
 * that launched a killed app, which
 * addNotificationResponseReceivedListener alone misses). Returns an
 * unsubscribe function — call once from the root layout. There is no
 * other notification-response listener attached anywhere in the app
 * (the old per-type handlers were superseded by this one), so nothing
 * competes with or overrides this routing.
 */
export function attachNotificationResponseRouter(): () => void {
  Notifications.getLastNotificationResponseAsync().then((response) => {
    if (!response) return;
    // Clear the stored response BEFORE navigating (the native clear is
    // synchronous) so a tap can't survive into the next launch and
    // re-trigger this navigation on every cold start.
    try {
      Notifications.clearLastNotificationResponse();
    } catch {
      // Native module unavailable — nothing to clear.
    }
    handleNotificationResponse(response);
  });

  const subscription = Notifications.addNotificationResponseReceivedListener(handleNotificationResponse);
  return () => subscription.remove();
}
