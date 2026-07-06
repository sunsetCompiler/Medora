import type { MedicationSchedule } from "./types";

export type MissedDoseAction = "take_now" | "skip_and_continue" | "none";

export interface MissedDoseGuidance {
  action: MissedDoseAction;
  message: string;
}

const GRACE_PERIOD_MINUTES = 30;
const CLOSE_TO_NEXT_DOSE_MINUTES = 180; // 3 hours

/**
 * Decides what to tell the user about a missed dose using exactly one
 * well-established, universal patient-safety rule: if it's close to
 * the next scheduled dose, skip the missed one rather than doubling
 * up. This is printed on essentially every medication label — it is
 * NOT a quantitative maximum-daily-dose calculation, because there's
 * no verified per-medicine dosing limit database backing this app.
 * Anything needing real dosing math should go to a doctor or
 * pharmacist, which the guidance always says explicitly.
 */
export function evaluateMissedDose(params: {
  minutesLate: number;
  minutesUntilNextDose: number | null;
}): MissedDoseGuidance {
  const { minutesLate, minutesUntilNextDose } = params;

  if (minutesLate < GRACE_PERIOD_MINUTES) {
    return { action: "none", message: "" };
  }

  if (
    minutesUntilNextDose !== null &&
    minutesUntilNextDose <= CLOSE_TO_NEXT_DOSE_MINUTES
  ) {
    return {
      action: "skip_and_continue",
      message:
        "It's close to your next scheduled dose. To avoid doubling up, skip this missed dose and continue with your regular schedule. If you're unsure, check with your doctor or pharmacist.",
    };
  }

  return {
    action: "take_now",
    message:
      "You can still take this dose now, then continue with your regular schedule as usual. If you're unsure, check with your doctor or pharmacist.",
  };
}

function timeToMinutesToday(time: string, now: Date): number {
  const [h, m] = time.split(":").map(Number);
  const slot = new Date(now);
  slot.setHours(h, m, 0, 0);
  return Math.round((now.getTime() - slot.getTime()) / 60000);
}

export interface MissedDoseStatus {
  slotTime: string;
  minutesLate: number;
  guidance: MissedDoseGuidance;
}

/**
 * Finds the most recent overdue slot for a medicine today and returns
 * guidance for it, or null if nothing is currently overdue (or the
 * medicine has no fixed schedule, e.g. "as needed").
 */
export function getMissedDoseStatus(
  schedule: MedicationSchedule,
  completed: boolean,
  now: Date = new Date()
): MissedDoseStatus | null {
  if (schedule.flexible || completed || !schedule.slots.length) return null;

  const withElapsed = schedule.slots
    .map((slot) => ({ slot, minutesLate: timeToMinutesToday(slot.time, now) }))
    .filter(({ minutesLate }) => minutesLate >= GRACE_PERIOD_MINUTES);

  if (!withElapsed.length) return null;

  // The most recently-passed overdue slot.
  withElapsed.sort((a, b) => a.minutesLate - b.minutesLate);
  const { slot, minutesLate } = withElapsed[0];

  const futureSlots = schedule.slots
    .map((s) => timeToMinutesToday(s.time, now))
    .filter((minutes) => minutes < 0); // negative = still upcoming today

  const minutesUntilNextDose = futureSlots.length
    ? Math.min(...futureSlots) * -1
    : null;

  return {
    slotTime: slot.time,
    minutesLate,
    guidance: evaluateMissedDose({ minutesLate, minutesUntilNextDose }),
  };
}
