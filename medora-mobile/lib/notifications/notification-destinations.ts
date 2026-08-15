/**
 * Pure decision logic for \"where does a tapped notification take the
 * user?\" — deliberately kept free of expo-notifications / expo-router /
 * react-native imports so it can be unit-tested from the backend's
 * vitest suite (the mobile app has no test runner) exactly like
 * lib/validation.ts.
 *
 * The backend's relationship-event pushes (medora-backend's
 * /api/notifications/relationship-event) carry an explicit
 * `data.screen` naming the destination — those are handled first. Every
 * other payload falls through to the legacy medicine / appointment
 * behaviors, and anything genuinely unknown goes to the app's neutral
 * home instead of arbitrarily opening the Reminders screen.
 */

/** Routes backend relationship-event pushes (`data.screen`) are allowed to direct the user to. Every entry must exist as a route in app/. */
export const RELATIONSHIP_SCREEN_ROUTES = [
  "/family",
  "/invitations",
  "/caregiver-dashboard",
  "/connect-patient",
] as const;

export type NotificationDestination =
  | { kind: "screen"; route: (typeof RELATIONSHIP_SCREEN_ROUTES)[number] }
  | { kind: "medicine"; id: string }
  | { kind: "grouped-medicines" }
  | { kind: "meeting-link"; url: string }
  | { kind: "home" };

/**
 * Maps a notification payload (the `data` object on a notification's
 * request content) to the destination the user should land on when
 * they tap it. Priority order:
 *
 *  1. `screen` — relationship-event pushes name their destination
 *     explicitly; only whitelisted routes are honored (never invent
 *     routes).
 *  2. `medicineId` — a single-medicine reminder opens that medicine.
 *  3. `medicineIds` — a grouped (multiple-medicine) reminder has no
 *     single medicine to open, so it keeps the legacy fallback to the
 *     Reminders screen.
 *  4. `meetingLink` — an online-appointment reminder opens the meeting
 *     link (legacy appointment behavior).
 *  5. anything else — genuinely unknown payload: go home (the (tabs)
 *     root), the app's neutral destination, instead of Reminders.
 */
export function destinationForNotificationData(
  data: Record<string, unknown> | undefined
): NotificationDestination {
  const screen = typeof data?.screen === "string" ? data.screen : undefined;
  if (screen) {
    const route = screen.startsWith("/") ? screen : `/${screen}`;
    // find() (rather than includes) narrows the matched value to the
    // whitelist's literal union, which is exactly the type expo-router's
    // push() wants.
    const matched = RELATIONSHIP_SCREEN_ROUTES.find((r) => r === route);
    if (matched) return { kind: "screen", route: matched };
    // A screen value that isn't on the whitelist is treated as unknown —
    // fall through to the normal payload checks rather than routing
    // anywhere arbitrary.
  }

  const medicineId = typeof data?.medicineId === "string" ? data.medicineId : undefined;
  if (medicineId) return { kind: "medicine", id: medicineId };

  const medicineIds = data?.medicineIds;
  if (Array.isArray(medicineIds) && medicineIds.length > 0) {
    return { kind: "grouped-medicines" };
  }

  const meetingLink = typeof data?.meetingLink === "string" ? data.meetingLink : undefined;
  if (meetingLink) return { kind: "meeting-link", url: meetingLink };

  return { kind: "home" };
}
