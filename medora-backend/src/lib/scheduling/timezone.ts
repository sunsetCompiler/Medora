/**
 * Timezone-aware "what time is it for this user" helpers — pulled out
 * of the missed-dose cron route so this specific logic (easy to get
 * subtly wrong, especially around DST transitions) is unit-testable
 * in isolation. See src/app/api/cron/missed-dose-check/route.ts for
 * why this exists at all: dose-slot times are bare "HH:MM" wall-clock
 * strings with no zone attached, so comparing them against "now"
 * requires knowing which zone that "now" should be evaluated in.
 */

/**
 * Returns the {hours, minutes} wall-clock time `date` represents in
 * `timeZone` (an IANA zone name, e.g. "America/New_York"), as total
 * minutes since midnight. Falls back to `date`'s own local time
 * (whatever timezone the running process is in) when `timeZone` is
 * missing or unrecognized — strictly no worse than assuming every
 * user is in the server's timezone, which was this route's entire
 * previous behavior.
 */
export function nowMinutesIn(date: Date, timeZone: string | undefined): number {
  if (!timeZone) return date.getHours() * 60 + date.getMinutes();
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hour: "numeric",
      minute: "numeric",
      hourCycle: "h23",
    }).formatToParts(date);
    const hour = Number(parts.find((p) => p.type === "hour")?.value ?? "0");
    const minute = Number(parts.find((p) => p.type === "minute")?.value ?? "0");
    return hour * 60 + minute;
  } catch {
    return date.getHours() * 60 + date.getMinutes();
  }
}

/** `date`'s calendar day in `timeZone`, as "yyyy-mm-dd" — so a daily idempotency key reflects the user's own local date, not the server's (relevant for anyone within ~12 hours of midnight in either direction of UTC). */
export function todayKeyIn(date: Date, timeZone: string | undefined): string {
  if (!timeZone) return date.toISOString().slice(0, 10);
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}
