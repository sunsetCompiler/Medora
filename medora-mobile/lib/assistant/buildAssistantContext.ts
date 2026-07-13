import { useMedicationStore } from "@/lib/stores/medication-store";
import { usePrescriptionHistoryStore } from "@/lib/stores/prescription-history-store";
import type { AssistantContext } from "@/lib/api/assistant";

// Capped so the request stays small and fast — the most recent scans
// are almost always what "previously scanned prescriptions" questions
// are actually about.
const MAX_RECENT_PRESCRIPTIONS = 5;

/**
 * Assembles the person's current medicine context from state the app
 * already has loaded (never a fresh fetch just for this) — see
 * medora-backend's src/app/api/assistant/chat/route.ts for how this is
 * used to answer questions like "why do I take this before breakfast?"
 * without requiring the medicine name.
 */
export function buildAssistantContext(): AssistantContext {
  const { medicines, schedule, interactions, safetySummary } = useMedicationStore.getState();
  const { records } = usePrescriptionHistoryStore.getState();

  return {
    medicines: medicines.map((m) => ({
      name: m.name,
      dosage: m.dosage,
      frequency: m.frequency,
      duration: m.duration,
      instructions: m.instructions,
    })),
    schedule: schedule.map((s) => ({
      medicineName: s.medicineName,
      slots: s.slots,
      explanation: s.explanation,
      flexible: s.flexible,
    })),
    interactions: interactions.map((i) => ({
      medicineNames: i.medicineNames,
      explanation: i.explanation,
      resolution: i.resolution,
    })),
    safetySummary: safetySummary || undefined,
    recentPrescriptions: records.slice(0, MAX_RECENT_PRESCRIPTIONS).map((r) => ({
      diagnosis: r.diagnosis,
      doctorName: r.doctorName,
      medicineNames: r.medicines.map((m) => m.name),
    })),
  };
}
