import { useMedicationStore } from "@/lib/stores/medication-store";
import { usePrescriptionHistoryStore } from "@/lib/stores/prescription-history-store";
import { useAuthStore } from "@/lib/stores/auth-store";
import { useSelectedPatientStore } from "@/lib/stores/selected-patient-store";
import { resolveUserRole } from "@/lib/types/roles";
import { resolvePatientsFromText } from "@/lib/assistant/resolvePatientReference";
import { getActiveMedicines, getSchedule, getAppointments, type CaregiverAssignment } from "@/lib/firebase/firestore";
import type { AssistantContext } from "@/lib/api/assistant";

// Capped so the request stays small and fast — the most recent scans
// are almost always what "previously scanned prescriptions" questions
// are actually about.
const MAX_RECENT_PRESCRIPTIONS = 5;

export type AssistantContextResult =
  | { kind: "ready"; context: AssistantContext; subjectPatientUid: string | null }
  | { kind: "needs-patient-selection" }
  | { kind: "ambiguous-patient"; candidates: CaregiverAssignment[] };

/** The signed-in account's own medicine context — unchanged from before role-awareness existed. */
function buildOwnContext(): AssistantContext {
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

/**
 * A linked patient's context, fetched live and gated by exactly the
 * permissions that patient granted (assignment.permissions) — the same
 * Firestore reads, and the same firestore.rules enforcement, the
 * caregiver dashboard already uses. Categories the patient hasn't
 * shared are never fetched at all (not fetched-then-hidden — genuinely
 * never requested), and are called out by name in `subjectNote` so the
 * model can say "I don't have access to that" instead of staying
 * silent or inventing an answer.
 */
async function buildPatientContext(assignment: CaregiverAssignment): Promise<AssistantContext> {
  const { permissions, careRecipientUid } = assignment;
  const canSeeMedicines = permissions.viewMedicines || permissions.viewAdherence;

  const [medicines, schedule, appointments] = await Promise.all([
    canSeeMedicines ? getActiveMedicines(careRecipientUid).catch(() => []) : Promise.resolve([]),
    canSeeMedicines ? getSchedule(careRecipientUid).catch(() => []) : Promise.resolve([]),
    permissions.viewAppointments ? getAppointments(careRecipientUid).catch(() => []) : Promise.resolve([]),
  ]);

  const unavailable: string[] = [];
  if (!permissions.viewMedicines && !permissions.viewAdherence) unavailable.push("medicines");
  if (!permissions.viewAdherence) unavailable.push("adherence detail (whether each dose was taken)");
  if (!permissions.viewAppointments) unavailable.push("appointments");

  const adherenceLine = permissions.viewAdherence && medicines.length
    ? `${medicines.filter((m) => m.completed).length} of ${medicines.length} medicines marked taken today.`
    : undefined;

  const notes = [
    `You are answering about ${assignment.careRecipientName}, not the person you're chatting with.`,
    adherenceLine,
    unavailable.length ? `Not shared with you: ${unavailable.join(", ")}. Say plainly that you don't have access rather than guessing.` : undefined,
  ].filter(Boolean).join(" ");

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
    subjectName: assignment.careRecipientName,
    subjectNote: notes,
  };
}

/**
 * Role- and patient-aware context assembly (Parts 15-20 of the
 * three-role spec). A plain patient account behaves exactly as before
 * (their own medicines/schedule/interactions). A family member or
 * caregiver may instead be asking about a linked patient — this
 * resolves WHICH patient deterministically (never an LLM guess):
 *   1. A relational phrase ("my father") matched against that
 *      relationship's stored label — unambiguous match wins outright;
 *      more than one match returns "ambiguous-patient" so the screen
 *      can ask which one, rather than picking one silently.
 *   2. Otherwise, the patient explicitly selected on the caregiver
 *      dashboard / "Ask Medora about them" action, if any.
 *   3. A professional caregiver with exactly one linked patient and no
 *      relational match is scoped to that patient automatically (nothing
 *      to disambiguate); with more than one and none selected, this
 *      returns "needs-patient-selection" rather than guessing.
 *   4. Otherwise, falls back to the signed-in account's own context —
 *      always correct for a plain patient, and correct for a family
 *      member asking about themselves.
 */
export async function buildAssistantContext(messageText: string): Promise<AssistantContextResult> {
  const role = resolveUserRole(useAuthStore.getState().profile?.role);
  if (role === "patient") {
    return { kind: "ready", context: buildOwnContext(), subjectPatientUid: null };
  }

  const { assignments, selectedPatientUid } = useSelectedPatientStore.getState();

  const relationalMatches = resolvePatientsFromText(messageText, assignments);
  if (relationalMatches.length > 1) {
    return { kind: "ambiguous-patient", candidates: relationalMatches };
  }
  if (relationalMatches.length === 1) {
    return {
      kind: "ready",
      context: await buildPatientContext(relationalMatches[0]),
      subjectPatientUid: relationalMatches[0].careRecipientUid,
    };
  }

  const explicitlySelected = assignments.find((a) => a.careRecipientUid === selectedPatientUid);
  if (explicitlySelected) {
    return {
      kind: "ready",
      context: await buildPatientContext(explicitlySelected),
      subjectPatientUid: explicitlySelected.careRecipientUid,
    };
  }

  if (role === "caregiver") {
    if (assignments.length === 1) {
      return {
        kind: "ready",
        context: await buildPatientContext(assignments[0]),
        subjectPatientUid: assignments[0].careRecipientUid,
      };
    }
    if (assignments.length > 1) {
      return { kind: "needs-patient-selection" };
    }
    // No linked patients at all yet — nothing to select, answer generically.
  }

  return { kind: "ready", context: buildOwnContext(), subjectPatientUid: null };
}
