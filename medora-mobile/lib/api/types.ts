// These mirror medora-backend's response shapes exactly (verified
// against a running instance). Keep in sync if the backend changes —
// this file has no logic of its own, just the wire format.

export interface ExtractedMedicineLine {
  name: string;
  dosage?: string;
  strength?: string;
  frequency?: string;
  duration?: string;
  instructions?: string;
  confidence: number;
}

export interface ExtractedPrescriptionMeta {
  doctorName?: string;
  clinicName?: string;
  diagnosis?: string;
}

export interface MedicineRecord {
  id: string;
  name: string;
  manufacturer: string;
  packSize: string;
  generic: string[];
  strengths: string[];
  discontinued: boolean;
}

export interface MatchResult {
  query: ExtractedMedicineLine;
  medicine: MedicineRecord | null;
  confidence: number;
  reason: string;
}

export interface TimeSlot {
  time: string;
  label: string;
}

export type TimingSource = "prescription" | "ingredient-preference" | "default-spread" | "manual";

export interface MedicationSchedule {
  medicationId: string;
  medicineName: string;
  slots: TimeSlot[];
  source: TimingSource;
  explanation: string;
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
  resolution?: string;
}

export interface ScheduleGenerateResponse {
  schedule: MedicationSchedule[];
  interactions: InteractionFinding[];
  safetySummary: string;
}

export interface MissedDoseGuidance {
  action: "take_now" | "skip_and_continue" | "none";
  message: string;
}

export interface MissedDoseStatus {
  slotTime: string;
  minutesLate: number;
  guidance: MissedDoseGuidance;
}

export interface LabelSection {
  label: string;
  text: string;
}

export interface IngredientLabelResult {
  ingredient: string;
  found: boolean;
  sections: LabelSection[];
  sourceUrl?: string;
}

/** A single medicine as tracked by the mobile app after review/import. */
/**
 * How a manually-added medicine repeats. Prescription-derived medicines
 * never set this — their timing comes entirely from the AI schedule
 * generator's reading of the prescription's frequency text, exactly as
 * before. This is additive: a medicine with no `recurrence` behaves
 * exactly as it always has.
 *
 * `interval` (every N days, anchored to `startDate`) is what actually
 * implements "alternate days" (N=2), "alternate weeks" (N=14),
 * "alternate months" (N≈60, a plain day-count approximation — medicines
 * are essentially never scheduled on a true rolling calendar-month
 * cadence in practice), and any other custom day interval, with one
 * shared mechanism rather than a separate one per option.
 */
export type RecurrencePattern =
  | { type: "daily" }
  | { type: "weekdays"; days: number[] } // 0=Sunday..6=Saturday
  | { type: "interval"; everyNDays: number }
  | { type: "monthly"; dayOfMonth: number }
  | { type: "yearly"; month: number; day: number } // month is 1-12
  | { type: "asNeeded" };

export interface Medicine {
  id: string;
  name: string;
  manufacturer: string;
  generic: string[];
  dosage: string;
  frequency: string;
  duration?: string;
  instructions: string;
  confidence: number;
  reason: string;
  completed: boolean;
  /**
   * The prescription this medicine was imported from, if any (older
   * medicines saved before this field existed simply won't have it).
   * Used only to support cascade-deleting a prescription's medicines —
   * see deletePrescriptionCascade in lib/firebase/firestore.ts.
   */
  prescriptionId?: string;

  /**
   * Set only on medicines added directly via "Add Medicine" (never on
   * prescription-derived ones). When present, medication-store.ts
   * builds this medicine's schedule entry directly from these fields
   * instead of asking the AI schedule generator to infer timing from
   * `frequency` text — the person already told the app exactly when
   * and how often, so there's nothing to infer.
   */
  manualSchedule?: {
    recurrence: RecurrencePattern;
    /** Clock times ("HH:mm") the medicine should be taken on days the recurrence applies. */
    times: string[];
    /** ISO date (yyyy-mm-dd) this medicine started/starts. Used as the anchor for interval/monthly/yearly recurrence. */
    startDate: string;
    /** ISO date (yyyy-mm-dd); absent means an ongoing/lifetime medication. */
    endDate?: string;
    notes?: string;
  };
}
