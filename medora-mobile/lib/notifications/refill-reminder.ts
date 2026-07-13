import * as Notifications from "expo-notifications";

/**
 * A single, fixed monthly "time to buy your medicines" reminder —
 * deliberately NOT tied to any specific medicine, stock estimate, or
 * pill count (the brief is explicit that this must never guess
 * remaining tablets). One reminder exists whenever there's at least
 * one active medicine; zero exist otherwise. Identified by a constant
 * notification identifier so it can be looked up and replaced/removed
 * directly, rather than needing to scan-and-filter like the per-dose
 * reminders in schedule-reminders.ts (those are keyed by medicineId in
 * their data payload; this one isn't about any single medicine, so it
 * gets its own fixed identifier instead).
 */

const REFILL_REMINDER_ID = "medora-monthly-refill-reminder";
const CHANNEL_ID = "medication-reminders";

function nextFirstOfMonthAt9am(): Date {
  const now = new Date();
  const date = new Date(now.getFullYear(), now.getMonth(), 1, 9, 0, 0, 0);
  if (date.getTime() <= now.getTime()) {
    date.setMonth(date.getMonth() + 1);
  }
  return date;
}

/** Exposed for the Dashboard's "monthly refill reminder" card — the same date the reminder itself is scheduled for. */
export function getNextRefillReminderDate(): Date {
  return nextFirstOfMonthAt9am();
}

/**
 * Ensures exactly one monthly refill reminder exists, scheduled for
 * 9:00 AM on the 1st of the next applicable month. Safe to call
 * repeatedly (e.g. every time the active medicine list changes) —
 * it always cancels any existing one first, so calling this twice
 * never creates a second reminder.
 */
export async function ensureMonthlyRefillReminder(): Promise<void> {
  await Notifications.cancelScheduledNotificationAsync(REFILL_REMINDER_ID).catch(() => {});

  await Notifications.scheduleNotificationAsync({
    identifier: REFILL_REMINDER_ID,
    content: {
      title: "💊 Time to buy your medicines",
      body: "It's a good time to check whether you need to buy more medicines for this month.",
      data: { type: "refill-reminder" },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date: nextFirstOfMonthAt9am(),
      channelId: CHANNEL_ID,
    },
  });
}

/** Removes the monthly refill reminder — called when the active medicine list becomes empty. */
export async function removeMonthlyRefillReminder(): Promise<void> {
  await Notifications.cancelScheduledNotificationAsync(REFILL_REMINDER_ID).catch(() => {});
}

/**
 * Keeps the refill reminder in sync with whether any medicines are
 * active: exactly one reminder when the list is non-empty, none when
 * it's empty. Call this after every medicine list change (add/remove/
 * load) — see lib/stores/medication-store.ts.
 */
export async function syncMonthlyRefillReminder(hasActiveMedicines: boolean): Promise<void> {
  if (hasActiveMedicines) {
    await ensureMonthlyRefillReminder();
  } else {
    await removeMonthlyRefillReminder();
  }
}
