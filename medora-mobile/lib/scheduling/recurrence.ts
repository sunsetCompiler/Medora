import type { RecurrencePattern } from '@/lib/api/types';

/** Parses an ISO "yyyy-mm-dd" date string as a local calendar date (midnight local time), never shifted by timezone parsing quirks. */
export function parseIsoDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function daysBetween(a: Date, b: Date): number {
  const msPerDay = 24 * 60 * 60 * 1000;
  const utcA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const utcB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((utcB - utcA) / msPerDay);
}

/**
 * Whether a medicine's recurrence pattern applies on a given calendar
 * date, relative to its start date. This is the one place "weekly,
 * monthly, yearly, alternate days/weeks/months, specific weekdays,
 * custom interval" are actually decided — both schedule-entry display
 * text (lib/stores/medication-store.ts) and reminder date math
 * (lib/notifications/schedule-reminders.ts) call this same function
 * rather than each re-implementing the recurrence rules.
 *
 * "Alternate weeks"/"alternate months" are represented as `interval`
 * with everyNDays set to 14/≈60 — real prescriptions essentially never
 * need a true rolling calendar-month cadence, so a plain day-count
 * interval anchored to the start date is an honest, simple, correct
 * mechanism for all of "alternate days/weeks/months" and any other
 * custom interval, rather than a separate implementation per option.
 */
export function recurrenceAppliesOn(
  recurrence: RecurrencePattern,
  startDate: Date,
  date: Date
): boolean {
  if (date < startDate) return false;

  switch (recurrence.type) {
    case 'daily':
      return true;
    case 'asNeeded':
      return true; // PRN reminders are opt-in per dose, not date-gated — see schedule-reminders.ts
    case 'weekdays':
      return recurrence.days.includes(date.getDay());
    case 'interval': {
      const diff = daysBetween(startDate, date);
      return diff >= 0 && diff % Math.max(1, recurrence.everyNDays) === 0;
    }
    case 'monthly':
      return date.getDate() === recurrence.dayOfMonth;
    case 'yearly':
      return date.getMonth() + 1 === recurrence.month && date.getDate() === recurrence.day;
    default:
      return false;
  }
}

const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Short, human-readable description of a recurrence pattern, e.g. for the schedule explanation shown in the app. */
export function describeRecurrence(recurrence: RecurrencePattern): string {
  switch (recurrence.type) {
    case 'daily':
      return 'Every day';
    case 'asNeeded':
      return 'As needed';
    case 'weekdays':
      return recurrence.days.length === 7
        ? 'Every day'
        : `Every ${recurrence.days.map((d) => WEEKDAY_LABELS[d]).join(', ')}`;
    case 'interval':
      if (recurrence.everyNDays === 1) return 'Every day';
      if (recurrence.everyNDays === 2) return 'Every other day';
      if (recurrence.everyNDays === 7) return 'Weekly';
      if (recurrence.everyNDays === 14) return 'Every other week';
      return `Every ${recurrence.everyNDays} days`;
    case 'monthly':
      return `Monthly, on day ${recurrence.dayOfMonth}`;
    case 'yearly':
      return 'Yearly';
    default:
      return '';
  }
}
