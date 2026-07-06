import { findDuplicateIngredients } from "@/lib/safety/duplicateIngredients";
import { TIMING_SEPARATION_RULES, TIMING_PREFERENCE_RULES } from "./timingRules";
import type {
  InteractionFinding,
  MedicationSchedule,
  ScheduleResult,
  TimeSlot,
  TimingSource,
} from "./types";

export interface SchedulableMedication {
  id: string;
  name: string;
  generic: string[];
  frequency: string;
  instructions?: string;
}

const MEAL_TIMES = { breakfast: 8 * 60, lunch: 13 * 60, dinner: 19 * 60 };
const BEFORE_FOOD_OFFSET = -30; // minutes
const AFTER_FOOD_OFFSET = 30;
const BEDTIME = 22 * 60;

function minutesToTime(minutes: number): string {
  const wrapped = ((minutes % 1440) + 1440) % 1440;
  const h = Math.floor(wrapped / 60);
  const m = wrapped % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function timeToMinutes(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

type InstructionHint =
  | "before-food"
  | "after-food"
  | "with-food"
  | "empty-stomach"
  | "bedtime"
  | "morning"
  | null;

function parseInstructionHint(instructions: string): InstructionHint {
  const text = instructions.toLowerCase();

  if (/bedtime|at night|before sleep/.test(text)) return "bedtime";
  if (/empty stomach/.test(text)) return "empty-stomach";
  if (/before (food|meal|breakfast)/.test(text)) return "before-food";
  if (/after (food|meal|breakfast|lunch|dinner)/.test(text)) return "after-food";
  if (/with (food|meal)/.test(text)) return "with-food";
  if (/morning/.test(text)) return "morning";

  return null;
}

/** How many times a day, from either our own dropdown strings or common shorthand (e.g. "1-0-1", "every 8 hours"). */
function parseSlotCount(frequency: string, instructions: string): number | "flexible" {
  const freq = frequency.toLowerCase().trim();
  const combined = `${freq} ${instructions.toLowerCase()}`;

  if (freq.includes("as needed")) return "flexible";
  if (freq.includes("every other day")) return 1;
  if (freq.includes("once")) return 1;
  if (freq.includes("twice")) return 2;
  if (freq.includes("three times")) return 3;

  const dashPattern = freq.match(/^\d(\s*-\s*\d){1,2}$/);
  if (dashPattern) {
    return dashPattern[0].split("-").filter((d) => d.trim() !== "0").length || 1;
  }

  const everyXHours = combined.match(/every\s+(\d{1,2})\s*hours?/);
  if (everyXHours) {
    const hours = parseInt(everyXHours[1], 10);
    if (hours > 0) return Math.max(1, Math.min(6, Math.round(24 / hours)));
  }

  return 1;
}

function slotsForCount(
  count: number,
  hint: InstructionHint
): { minutes: number[]; source: TimingSource; explanation: string } {
  if (hint === "bedtime") {
    return {
      minutes: [BEDTIME],
      source: "prescription",
      explanation: "Scheduled at bedtime because your prescription says to take it at night.",
    };
  }

  if (hint === "empty-stomach" || hint === "before-food") {
    const meals = [MEAL_TIMES.breakfast, MEAL_TIMES.lunch, MEAL_TIMES.dinner].slice(0, count);
    return {
      minutes: meals.map((m) => m + BEFORE_FOOD_OFFSET),
      source: "prescription",
      explanation:
        hint === "empty-stomach"
          ? "Scheduled before meals on an empty stomach because your prescription says so."
          : "Scheduled shortly before meals because your prescription says to take it before food.",
    };
  }

  if (hint === "after-food" || hint === "with-food") {
    const meals = [MEAL_TIMES.breakfast, MEAL_TIMES.lunch, MEAL_TIMES.dinner].slice(0, count);
    return {
      minutes: meals.map((m) => m + AFTER_FOOD_OFFSET),
      source: "prescription",
      explanation:
        hint === "with-food"
          ? "Scheduled with meals because your prescription says to take it with food."
          : "Scheduled shortly after meals because your prescription says to take it after food.",
    };
  }

  if (hint === "morning") {
    return {
      minutes: [MEAL_TIMES.breakfast],
      source: "prescription",
      explanation: "Scheduled in the morning because your prescription says so.",
    };
  }

  // No explicit instruction — spread evenly across waking hours.
  const spreadDefaults: Record<number, number[]> = {
    1: [MEAL_TIMES.breakfast],
    2: [MEAL_TIMES.breakfast, MEAL_TIMES.dinner],
    3: [MEAL_TIMES.breakfast, MEAL_TIMES.lunch, MEAL_TIMES.dinner],
  };

  const minutes = spreadDefaults[count] ?? spreadDefaults[3];

  return {
    minutes,
    source: "default-spread",
    explanation: `Spread evenly through the day based on taking it ${count} time${
      count === 1 ? "" : "s"
    } a day.`,
  };
}

function labelFor(minutes: number): string {
  const wrapped = ((minutes % 1440) + 1440) % 1440;
  if (wrapped < 11 * 60) return "Morning";
  if (wrapped < 16 * 60) return "Afternoon";
  if (wrapped < 20 * 60) return "Evening";
  return "Night";
}

function matchesIngredientList(generic: string[], list: string[]): string | null {
  const lowerList = list.map((l) => l.toLowerCase());
  for (const ingredient of generic) {
    if (lowerList.includes(ingredient.trim().toLowerCase())) return ingredient;
  }
  return null;
}

interface WorkingSchedule extends MedicationSchedule {
  minutes: number[];
  pinned: boolean; // true when timing came directly from the prescription — never overridden
}

/**
 * Generates a suggested daily timeline and classifies any timing
 * interactions found. Pure function — no network calls, no invented
 * severities. Only the small curated TIMING_SEPARATION_RULES set can
 * produce a "timing-resolvable" classification; everything else that
 * shares an ingredient is "monitoring-required", never auto-resolved.
 */
export function generateSchedule(
  medications: SchedulableMedication[]
): ScheduleResult {
  const working: WorkingSchedule[] = medications.map((med) => {
    const instructions = med.instructions ?? "";
    const hint = parseInstructionHint(instructions);
    const slotCount = parseSlotCount(med.frequency, instructions);

    if (slotCount === "flexible") {
      return {
        medicationId: med.id,
        medicineName: med.name,
        slots: [],
        source: "prescription",
        explanation: "Taken as needed — no fixed schedule applied.",
        flexible: true,
        minutes: [],
        pinned: true,
      };
    }

    // Ingredient timing preference only applies when there's no
    // explicit instruction from the prescription itself.
    let { minutes, source, explanation } = slotsForCount(slotCount, hint);

    if (hint === null) {
      const preference = TIMING_PREFERENCE_RULES.find((rule) =>
        matchesIngredientList(med.generic, rule.ingredients)
      );

      if (preference) {
        minutes = [MEAL_TIMES.breakfast + BEFORE_FOOD_OFFSET];
        if (slotCount > 1) {
          // Repeat preference timing isn't really meaningful beyond
          // once-daily meds, so extra doses still spread through the day.
          const rest = slotsForCount(slotCount - 1, null).minutes;
          minutes = [MEAL_TIMES.breakfast + BEFORE_FOOD_OFFSET, ...rest];
        }
        source = "ingredient-preference";
        explanation = `Scheduled ${preference.label} because ${preference.reason}.`;
      }
    }

    return {
      medicationId: med.id,
      medicineName: med.name,
      slots: minutes.map((m) => ({ time: minutesToTime(m), label: labelFor(m) })),
      source,
      explanation,
      flexible: false,
      minutes,
      pinned: source === "prescription",
    };
  });

  const interactions: InteractionFinding[] = [];

  // Apply curated timing-separation rules pairwise.
  for (let i = 0; i < medications.length; i++) {
    for (let j = i + 1; j < medications.length; j++) {
      const medA = medications[i];
      const medB = medications[j];
      const schedA = working[i];
      const schedB = working[j];

      if (schedA.flexible || schedB.flexible) continue;

      const rule = TIMING_SEPARATION_RULES.find(
        (r) =>
          (matchesIngredientList(medA.generic, r.a) &&
            matchesIngredientList(medB.generic, r.b)) ||
          (matchesIngredientList(medA.generic, r.b) &&
            matchesIngredientList(medB.generic, r.a))
      );

      if (!rule) continue;

      const requiredGapMinutes = rule.minHoursApart * 60;

      // Find the closest pair of times between the two medicines.
      let closestGap = Infinity;
      let closestPair: [number, number] = [schedA.minutes[0], schedB.minutes[0]];

      for (const ta of schedA.minutes) {
        for (const tb of schedB.minutes) {
          const gap = Math.min(
            Math.abs(ta - tb),
            1440 - Math.abs(ta - tb)
          );
          if (gap < closestGap) {
            closestGap = gap;
            closestPair = [ta, tb];
          }
        }
      }

      if (closestGap >= requiredGapMinutes) continue; // already fine

      if (schedA.pinned && schedB.pinned) {
        interactions.push({
          classification: "monitoring-required",
          medicineNames: [medA.name, medB.name],
          ingredientsInvolved: [
            matchesIngredientList(medA.generic, rule.a) ??
              matchesIngredientList(medA.generic, rule.b) ??
              "",
            matchesIngredientList(medB.generic, rule.b) ??
              matchesIngredientList(medB.generic, rule.a) ??
              "",
          ].filter(Boolean),
          explanation: `${rule.reason} Usually these are separated by at least ${rule.minHoursApart} hours, but both are prescribed at fixed times closer than that.`,
          resolution:
            "Not changed automatically because both timings come directly from your prescription — please confirm with your doctor or pharmacist.",
        });
        continue;
      }

      // Shift whichever one isn't pinned to a prescribed time.
      const movable = schedA.pinned ? schedB : schedA;
      const anchor = schedA.pinned ? closestPair[0] : closestPair[1];
      const movableIndex = schedA.pinned ? 1 : 0;
      const currentTime = closestPair[movableIndex];

      const forward = anchor + requiredGapMinutes;
      const backward = anchor - requiredGapMinutes;
      const newTime =
        Math.abs(forward - currentTime) <= Math.abs(backward - currentTime)
          ? forward
          : backward;

      const idx = movable.minutes.indexOf(currentTime);
      if (idx !== -1) {
        movable.minutes[idx] = newTime;
        movable.slots[idx] = { time: minutesToTime(newTime), label: labelFor(newTime) };
      }

      interactions.push({
        classification: "timing-resolvable",
        medicineNames: [medA.name, medB.name],
        ingredientsInvolved: [
          matchesIngredientList(medA.generic, rule.a) ??
            matchesIngredientList(medA.generic, rule.b) ??
            "",
          matchesIngredientList(medB.generic, rule.b) ??
            matchesIngredientList(medB.generic, rule.a) ??
            "",
        ].filter(Boolean),
        explanation: rule.reason,
        resolution: `${movable.medicineName} was moved to ${minutesToTime(
          newTime
        )} to keep at least ${rule.minHoursApart} hours between them.`,
      });
    }
  }

  // Duplicate ingredients are always monitoring-required — scheduling
  // cannot resolve "the same ingredient twice", only a dose change can.
  const duplicates = findDuplicateIngredients(
    medications.map((m) => ({ name: m.name, generic: m.generic }))
  );

  for (const group of duplicates) {
    interactions.push({
      classification: "monitoring-required",
      medicineNames: group.medicineNames,
      ingredientsInvolved: [group.ingredient],
      explanation: `${group.ingredient} appears in more than one of your medicines.`,
      resolution:
        "Scheduling can't resolve this — please check the combined daily amount with your doctor or pharmacist.",
    });
  }

  const schedule: MedicationSchedule[] = working.map((w) => ({
    medicationId: w.medicationId,
    medicineName: w.medicineName,
    slots: [...w.slots].sort((a, b) => timeToMinutes(a.time) - timeToMinutes(b.time)),
    source: w.source,
    explanation: w.explanation,
    flexible: w.flexible,
  }));

  return { schedule, interactions };
}
