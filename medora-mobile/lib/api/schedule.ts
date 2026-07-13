import { apiClient, toApiError } from "./client";
import type {
  MedicationSchedule,
  ScheduleGenerateResponse,
  MissedDoseStatus,
} from "./types";

export interface SchedulableMedicine {
  id: string;
  name: string;
  generic: string[];
  frequency: string;
  instructions?: string;
}

/**
 * Generates the daily schedule, interaction findings, and safety
 * summary — all via the Clinical Rules Engine on the backend. Never
 * scheduled or analyzed on-device.
 */
export async function generateSchedule(
  medicines: SchedulableMedicine[]
): Promise<ScheduleGenerateResponse> {
  try {
    const { data } = await apiClient.post<ScheduleGenerateResponse>(
      "/api/schedule/generate",
      { medicines }
    );
    return data;
  } catch (error) {
    throw toApiError(error);
  }
}

/**
 * Asks the backend's missed-dose engine what to do about an overdue
 * dose. Never reasoned about locally — see medora-backend's
 * src/lib/scheduling/missedDose.ts for why this is deliberately
 * conservative (no invented dosing math).
 */
export async function getMissedDoseStatus(
  schedule: MedicationSchedule,
  completed: boolean,
  now: Date = new Date()
): Promise<MissedDoseStatus | null> {
  try {
    const { data } = await apiClient.post<{ status: MissedDoseStatus | null }>(
      "/api/schedule/missed-dose",
      { schedule, completed, now: now.toISOString() }
    );
    return data.status;
  } catch (error) {
    throw toApiError(error);
  }
}
