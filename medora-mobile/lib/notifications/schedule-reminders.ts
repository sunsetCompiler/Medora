import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import type { Medicine, MedicationSchedule, RecurrencePattern } from "@/lib/api/types";
import { parseIsoDate, recurrenceAppliesOn } from "@/lib/scheduling/recurrence";

/** Single Android notification channel used for every medication reminder. */
const CHANNEL_ID = "medication-reminders";
/** Two reminders scheduled within this many minutes of each other get grouped into one notification instead of firing separately. */
const GROUPING_WINDOW_MINUTES = 5;

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

/**
 * Requests notification permission and, on Android, creates the single
 * channel every reminder in this file schedules against. Safe to call
 * repeatedly (e.g. on every app launch) — both operations are no-ops
 * once already granted/created.
 */
export async function registerForNotifications(): Promise<boolean> {
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: "Medication reminders",
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: "#171717",
    });
  }

  const { status: existingStatus } = await Notifications.getPermissionsAsync();
  if (existingStatus === "granted") return true;

  const { status } = await Notifications.requestPermissionsAsync();
  return status === "granted";
}

/** Alias kept for the Reminders screen's explicit "enable" action — identical behavior to registerForNotifications. */
export const requestNotificationPermission = registerForNotifications;

async function hasNotificationPermission(): Promise<boolean> {
  const { status } = await Notifications.getPermissionsAsync();
  return status === "granted";
}

const MAX_LOOKAHEAD_DAYS = 60;

/**
 * Finds the next moment `time` (HH:mm) occurs, offset by
 * `offsetMinutes`, that's both in the future AND a day the medicine's
 * recurrence pattern actually applies to. Medicines with no recurrence
 * (all prescription-derived ones, and manually-added "every day"
 * medicines) behave exactly as before — every day matches. This is
 * what actually implements weekly/monthly/yearly/alternate-day/
 * specific-weekday/custom-interval reminders: each time this function
 * runs (on every app load and after every medicine change, same as
 * always), it just needs to find the next date satisfying the rule,
 * scanning forward day by day rather than assuming tomorrow always
 * qualifies.
 */
function nextOccurrence(
  time: string,
  offsetMinutes: number,
  recurrence?: { pattern: RecurrencePattern; startDate: Date }
): Date | null {
  const [h, m] = time.split(":").map(Number);

  for (let dayOffset = 0; dayOffset <= MAX_LOOKAHEAD_DAYS; dayOffset++) {
    const date = new Date();
    date.setDate(date.getDate() + dayOffset);
    date.setHours(h, m, 0, 0);
    date.setMinutes(date.getMinutes() + offsetMinutes);

    if (date.getTime() < Date.now()) continue; // must be in the future

    if (recurrence && !recurrenceAppliesOn(recurrence.pattern, recurrence.startDate, date)) {
      continue;
    }

    return date;
  }

  // No qualifying date within the lookahead window (e.g. a yearly
  // reminder whose date already passed this scan range) — better to
  // skip silently than to schedule at the wrong time.
  return null;
}

interface ReminderCandidate {
  date: Date;
  medicineId: string;
  medicineName: string;
  dosage: string;
}

async function scheduleSingle(
  date: Date,
  title: string,
  body: string | undefined,
  medicineId: string
): Promise<void> {
  await Notifications.scheduleNotificationAsync({
    content: { title, body, data: { medicineId } },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date,
      channelId: CHANNEL_ID,
    },
  });
}

/**
 * Groups reminder candidates that land within GROUPING_WINDOW_MINUTES
 * of each other into a single notification listing every medicine
 * involved, instead of firing one notification per medicine —
 * avoiding the "three notifications in the same minute" pileup when
 * several medicines happen to share a dose time. Candidates more than
 * the window apart are scheduled individually as before.
 *
 * Only applied to the "X minutes before" and "at time" stages (see
 * scheduleReminders below) — deliberately NOT to the "still not taken"
 * follow-up nags, so that marking one medicine as taken
 * (cancelRemindersForMedicine) can precisely cancel only that
 * medicine's own follow-up reminder without silencing another
 * medicine's still-pending one.
 */
async function scheduleGrouped(
  candidates: ReminderCandidate[],
  titleFor: (names: string[]) => string,
  bodyFor: (candidates: ReminderCandidate[]) => string | undefined
): Promise<void> {
  const sorted = [...candidates].sort((a, b) => a.date.getTime() - b.date.getTime());
  const used = new Array(sorted.length).fill(false);

  for (let i = 0; i < sorted.length; i++) {
    if (used[i]) continue;
    const group = [sorted[i]];
    used[i] = true;

    for (let j = i + 1; j < sorted.length; j++) {
      if (used[j]) continue;
      const minutesApart = Math.abs(sorted[j].date.getTime() - sorted[i].date.getTime()) / 60_000;
      if (minutesApart <= GROUPING_WINDOW_MINUTES) {
        group.push(sorted[j]);
        used[j] = true;
      }
    }

    const names = group.map((c) => c.medicineName);
    await Notifications.scheduleNotificationAsync({
      content: {
        title: titleFor(names),
        body: bodyFor(group),
        data:
          group.length === 1
            ? { medicineId: group[0].medicineId }
            : { medicineIds: group.map((c) => c.medicineId) },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        // Earliest time in the group — never fires late for any medicine in it.
        date: group[0].date,
        channelId: CHANNEL_ID,
      },
    });
  }
}

/**
 * Cancels every previously scheduled reminder and reschedules the full
 * flow (5 min before -> at time -> 10 min after if not completed -> 15
 * min after) for each dose slot of each medicine currently in the
 * schedule. Called after every medicine add/remove/edit/schedule
 * refresh (see lib/stores/medication-store.ts) so reminders always
 * reflect the medicine list exactly as it stands now — removed
 * medicines lose their reminders, edited ones get fresh reminders at
 * their new times, and nothing lingers from a medicine that's gone.
 *
 * Medicines added manually with an explicit recurrence pattern (see
 * lib/scheduling/recurrence.ts) only get scheduled on days that
 * pattern actually applies to — everything else (all prescription-
 * derived medicines, and manually-added "every day" ones) keeps the
 * original every-day behavior exactly as before.
 *
 * "5 minutes before" and "at time" reminders that land within a few
 * minutes of each other (e.g. two medicines both due at 8pm) are
 * grouped into one notification rather than firing separately — see
 * scheduleGrouped() above. The "10/15 minutes after, still not taken"
 * follow-ups stay per-medicine so marking one as taken cancels exactly
 * that medicine's own nag, never another medicine's.
 *
 * No-ops (without throwing) when notification permission hasn't been
 * granted, so callers can call this unconditionally after every
 * medicine change without needing to track permission state themselves.
 *
 * Built on Expo's local notification scheduling so it works without a
 * push backend. The "10/15 min after if not completed" steps are
 * scheduled unconditionally up front (Expo doesn't support cancelling a
 * scheduled notification based on later app state) — the notification
 * content itself prompts the user to check the app, where the real
 * missed-dose status is always fetched live from the backend (see
 * lib/api/schedule.ts) rather than trusted from whatever was true when
 * the notification was scheduled.
 */
export async function scheduleReminders(
  medicines: Medicine[],
  schedule: MedicationSchedule[]
): Promise<void> {
  await cancelAllMedicineReminders();

  if (!(await hasNotificationPermission())) return;

  const beforeCandidates: ReminderCandidate[] = [];
  const atTimeCandidates: ReminderCandidate[] = [];

  for (const entry of schedule) {
    if (entry.flexible) continue;
    const medicine = medicines.find((m) => m.id === entry.medicationId);
    if (!medicine) continue;

    const recurrence = medicine.manualSchedule
      ? { pattern: medicine.manualSchedule.recurrence, startDate: parseIsoDate(medicine.manualSchedule.startDate) }
      : undefined;

    for (const slot of entry.slots) {
      const beforeDate = nextOccurrence(slot.time, -5, recurrence);
      if (beforeDate) {
        beforeCandidates.push({ date: beforeDate, medicineId: medicine.id, medicineName: medicine.name, dosage: medicine.dosage });
      }

      const atDate = nextOccurrence(slot.time, 0, recurrence);
      if (atDate) {
        atTimeCandidates.push({ date: atDate, medicineId: medicine.id, medicineName: medicine.name, dosage: medicine.dosage });
      }

      const after10 = nextOccurrence(slot.time, 10, recurrence);
      if (after10) {
        await scheduleSingle(
          after10,
          `Did you take ${medicine.name}?`,
          "Tap to mark it done, or check your missed-dose guidance.",
          medicine.id
        );
      }

      const after15 = nextOccurrence(slot.time, 15, recurrence);
      if (after15) {
        await scheduleSingle(
          after15,
          `Reminder: ${medicine.name}`,
          "Still not marked taken — open Medora for guidance.",
          medicine.id
        );
      }
    }
  }

  await scheduleGrouped(
    beforeCandidates,
    (names) => (names.length === 1 ? `${names[0]} in 5 minutes` : `${names.length} medicines in 5 minutes`),
    (group) => (group.length === 1 ? group[0].dosage : group.map((c) => c.medicineName).join(", "))
  );

  await scheduleGrouped(
    atTimeCandidates,
    (names) => (names.length === 1 ? `Time for ${names[0]}` : `Time for ${names.length} medicines`),
    (group) => (group.length === 1 ? group[0].dosage : group.map((c) => c.medicineName).join(", "))
  );
}

export async function cancelAllReminders(): Promise<void> {
  await Notifications.cancelAllScheduledNotificationsAsync();
}

/**
 * Cancels only medicine-owned reminders (identified by `data.medicineId`/
 * `data.medicineIds`, the same shape cancelRemindersForMedicine already
 * matches on) — never appointment reminders (`data.appointmentId`, see
 * lib/notifications/appointment-reminders.ts) or any other notification
 * type that might be added later.
 *
 * This replaced an unconditional `cancelAllScheduledNotificationsAsync()`
 * call here, which was a real production bug: every time scheduleReminders
 * ran (essentially every app launch with at least one medicine, and every
 * medicine add/edit/remove — see lib/stores/medication-store.ts), it wiped
 * out every previously-scheduled appointment reminder too, and nothing
 * ever restored them until the user happened to re-open and re-save that
 * specific appointment. Appointment reminders could silently stop firing
 * with no error surfaced anywhere. See also appointment-store.ts's load(),
 * which now proactively reschedules appointment reminders on every load —
 * together these two fixes both stop the bug going forward and self-heal
 * any install that already lost its appointment reminders to it.
 */
async function cancelAllMedicineReminders(): Promise<void> {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  const medicineOwned = scheduled.filter((n) => {
    const data = n.content.data as { medicineId?: string; medicineIds?: string[] } | undefined;
    return data?.medicineId !== undefined || data?.medicineIds !== undefined;
  });
  await Promise.all(
    medicineOwned.map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier).catch(() => {}))
  );
}

/**
 * Cancels only the currently-scheduled reminders for one medicine —
 * used when the person marks a dose as taken (see
 * lib/stores/medication-store.ts's toggleCompleted), so the 10/15-
 * minute-after nags for a dose they already took don't keep firing.
 * Every other medicine's reminders are left untouched. Matches both
 * single-medicine notifications (data.medicineId) and grouped ones
 * (data.medicineIds) — for a grouped "before"/"at time" notification
 * that includes this medicine alongside others, the whole grouped
 * notification is cancelled (there's no way to edit a notification
 * already scheduled with the OS to remove just one medicine from its
 * text), which is why the 10/15-minute follow-ups are deliberately
 * NOT grouped — those stay precise per medicine.
 */
export async function cancelRemindersForMedicine(medicineId: string): Promise<void> {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  const matching = scheduled.filter((n) => {
    const data = n.content.data as { medicineId?: string; medicineIds?: string[] } | undefined;
    return data?.medicineId === medicineId || data?.medicineIds?.includes(medicineId);
  });
  await Promise.all(
    matching.map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier))
  );
}

export async function getScheduledReminders() {
  return Notifications.getAllScheduledNotificationsAsync();
}

/**
 * Wires up "tap a reminder to open Medora" navigation. Returns an
 * unsubscribe function, meant to be called once from the root layout.
 * Also checks for a response that arrived while the app was fully
 * cold-started (killed, not backgrounded) from a notification tap,
 * since addNotificationResponseReceivedListener alone misses that case.
 * Grouped notifications (multiple medicines) have no single medicineId
 * to navigate to, so they fall back to the Reminders screen, same as
 * any other reminder without one.
 */
export function attachNotificationResponseHandler(
  onMedicineTapped: (medicineId: string | undefined) => void
): () => void {
  Notifications.getLastNotificationResponseAsync().then((response) => {
    if (!response) return;
    const data = response.notification.request.content.data as
      | { medicineId?: string }
      | undefined;
    onMedicineTapped(data?.medicineId);
    Notifications.clearLastNotificationResponseAsync().catch(() => {});
  });

  const subscription = Notifications.addNotificationResponseReceivedListener((response) => {
    const data = response.notification.request.content.data as
      | { medicineId?: string }
      | undefined;
    onMedicineTapped(data?.medicineId);
  });

  return () => subscription.remove();
}
