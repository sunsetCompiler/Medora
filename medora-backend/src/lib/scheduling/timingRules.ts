/**
 * These are NOT an attempt at a general drug-interaction database.
 * They're a small, deliberately narrow set of absorption-timing facts
 * that are standard, uncontroversial patient-counseling points found
 * in essentially every pharmacology reference and package insert
 * (e.g. "separate levothyroxine from calcium by 4 hours"). Nothing
 * here asserts danger or severity — it only concerns whether spacing
 * two doses apart improves absorption.
 *
 * This is intentionally a plain data file so it's easy to review,
 * extend, or remove entries from without touching any logic — see
 * generateSchedule.ts for how it's applied. If you're not confident a
 * rule belongs here, leave it out; the scheduler falls back to
 * flagging shared ingredients for manual review instead of guessing.
 */

export interface TimingSeparationRule {
  /** Ingredient name variants on one side of the pair (case-insensitive). */
  a: string[];
  /** Ingredient name variants on the other side of the pair. */
  b: string[];
  minHoursApart: number;
  reason: string;
}

export const TIMING_SEPARATION_RULES: TimingSeparationRule[] = [
  {
    a: ["levothyroxine"],
    b: ["calcium", "calcium carbonate", "calcium citrate"],
    minHoursApart: 4,
    reason:
      "Calcium can bind levothyroxine in the gut and reduce how much is absorbed.",
  },
  {
    a: ["levothyroxine"],
    b: ["iron", "ferrous sulfate", "ferrous fumarate", "ferrous gluconate"],
    minHoursApart: 4,
    reason: "Iron can bind levothyroxine and reduce how much is absorbed.",
  },
  {
    a: ["iron", "ferrous sulfate", "ferrous fumarate", "ferrous gluconate"],
    b: ["calcium", "calcium carbonate", "calcium citrate"],
    minHoursApart: 2,
    reason: "Calcium can reduce how much iron is absorbed.",
  },
  {
    a: ["iron", "ferrous sulfate", "ferrous fumarate", "ferrous gluconate"],
    b: [
      "antacid",
      "aluminium hydroxide",
      "aluminum hydroxide",
      "magnesium hydroxide",
      "magaldrate",
    ],
    minHoursApart: 2,
    reason: "Antacids can reduce how much iron is absorbed.",
  },
  {
    a: ["aspirin"],
    b: [
      "antacid",
      "aluminium hydroxide",
      "aluminum hydroxide",
      "magnesium hydroxide",
      "magaldrate",
    ],
    minHoursApart: 2,
    reason:
      "Antacids can change stomach pH in a way that may reduce aspirin absorption.",
  },
  {
    a: ["ciprofloxacin", "levofloxacin", "norfloxacin", "ofloxacin"],
    b: [
      "calcium",
      "iron",
      "antacid",
      "aluminium hydroxide",
      "aluminum hydroxide",
      "magnesium hydroxide",
      "zinc",
    ],
    minHoursApart: 2,
    reason:
      "Calcium, iron, and antacids can bind this antibiotic and reduce how much is absorbed.",
  },
];

/**
 * Per-ingredient default timing preference, used ONLY when the
 * prescription's own instructions don't already say when to take it.
 * A prescriber's explicit instruction always wins over this table.
 */
export interface TimingPreferenceRule {
  ingredients: string[];
  label: string;
  reason: string;
}

export const TIMING_PREFERENCE_RULES: TimingPreferenceRule[] = [
  {
    ingredients: [
      "pantoprazole",
      "omeprazole",
      "esomeprazole",
      "rabeprazole",
      "lansoprazole",
      "dexlansoprazole",
    ],
    label: "before breakfast",
    reason: "this class of medicine works best on an empty stomach",
  },
  {
    ingredients: ["alendronate", "risedronate", "ibandronate"],
    label: "before breakfast",
    reason:
      "this medicine needs to be taken on an empty stomach and absorbs poorly with food",
  },
  {
    ingredients: ["metformin"],
    label: "with food",
    reason: "taking it with food commonly reduces stomach upset",
  },
];
