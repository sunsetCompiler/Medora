export interface TimeSlot {
  /** 24-hour "HH:MM" */
  time: string;
  /** Human label, e.g. "Morning" */
  label: string;
}

export type TimingSource =
  | "prescription" // taken directly from the doctor's own written instructions
  | "ingredient-preference" // from the small curated per-ingredient preference table
  | "default-spread"; // no info available, spread evenly across the day

export interface MedicationSchedule {
  medicationId: string;
  medicineName: string;
  slots: TimeSlot[];
  /** Where the timing decision came from — never invented if "prescription". */
  source: TimingSource;
  explanation: string;
  /** True if this medicine doesn't have fixed clock times (e.g. "as needed"). */
  flexible: boolean;
}

export type InteractionClassification =
  | "timing-resolvable"
  | "monitoring-required"
  | "unresolved";

export interface InteractionFinding {
  classification: InteractionClassification;
  medicineNames: string[];
  ingredientsInvolved: string[];
  explanation: string;
  /** What the schedule actually did about it, if anything. */
  resolution?: string;
}

export interface ScheduleResult {
  schedule: MedicationSchedule[];
  interactions: InteractionFinding[];
}
