import { create } from "zustand";
import { scheduleReminders, cancelRemindersForMedicine } from "@/lib/notifications/schedule-reminders";
import { syncMonthlyRefillReminder } from "@/lib/notifications/refill-reminder";
import { describeRecurrence } from "@/lib/scheduling/recurrence";
import type {
  Medicine,
  MedicationSchedule,
  InteractionFinding,
} from "@/lib/api/types";
import {
  getActiveMedicines,
  addActiveMedicine,
  addActiveMedicines,
  removeActiveMedicine,
  updateActiveMedicine,
  setMedicineCompleted,
  saveSchedule,
} from "@/lib/firebase/firestore";
import { generateSchedule } from "@/lib/api/schedule";

interface MedicationState {
  medicines: Medicine[];
  schedule: MedicationSchedule[];
  interactions: InteractionFinding[];
  safetySummary: string;
  isLoading: boolean;

  loadMedicines: (uid: string) => Promise<void>;
  addMedicine: (uid: string, medicine: Medicine) => Promise<void>;
  addMedicines: (uid: string, medicines: Medicine[]) => Promise<void>;
  removeMedicine: (uid: string, medicineId: string) => Promise<void>;
  updateMedicine: (uid: string, medicine: Medicine) => Promise<void>;
  toggleCompleted: (uid: string, medicineId: string) => Promise<void>;
  refreshSchedule: (uid: string) => Promise<void>;
  clear: () => void;
}

/** Builds a MedicationSchedule entry directly from a manually-added medicine's own explicit choices — no AI inference involved, since the person already said exactly when and how often. */
function buildManualScheduleEntry(medicine: Medicine): MedicationSchedule {
  const manual = medicine.manualSchedule!;
  const isAsNeeded = manual.recurrence.type === "asNeeded";

  return {
    medicationId: medicine.id,
    medicineName: medicine.name,
    slots: isAsNeeded
      ? []
      : manual.times.map((time) => ({ time, label: describeRecurrence(manual.recurrence) })),
    source: "manual",
    explanation: isAsNeeded
      ? manual.notes || "Take as needed."
      : [describeRecurrence(manual.recurrence), manual.notes].filter(Boolean).join(" — "),
    flexible: isAsNeeded,
  };
}

export const useMedicationStore = create<MedicationState>((set, get) => ({
  medicines: [],
  schedule: [],
  interactions: [],
  safetySummary: "",
  isLoading: false,

  async loadMedicines(uid) {
    set({ isLoading: true });
    try {
      const medicines = await getActiveMedicines(uid);
      set({ medicines });
      await get().refreshSchedule(uid);
    } finally {
      set({ isLoading: false });
    }
  },

  async addMedicine(uid, medicine) {
    await addActiveMedicine(uid, medicine);
    set((state) => ({ medicines: [...state.medicines, medicine] }));
    await get().refreshSchedule(uid);
  },

  /**
   * Adds every medicine from one scanned prescription in a single
   * atomic write, then refreshes the schedule/reminders exactly once
   * — see addActiveMedicines' doc comment in lib/firebase/firestore.ts
   * for why this exists instead of calling addMedicine in a loop:
   * that pattern could partially save a prescription if interrupted,
   * and separately re-ran schedule generation + a full notification
   * cancel-and-reschedule cycle once per medicine instead of once
   * total.
   */
  async addMedicines(uid, medicines) {
    if (!medicines.length) return;
    await addActiveMedicines(uid, medicines);
    set((state) => ({ medicines: [...state.medicines, ...medicines] }));
    await get().refreshSchedule(uid);
  },

  async removeMedicine(uid, medicineId) {
    await removeActiveMedicine(uid, medicineId);
    set((state) => ({
      medicines: state.medicines.filter((m) => m.id !== medicineId),
    }));
    await get().refreshSchedule(uid);
  },

  async updateMedicine(uid, medicine) {
    await updateActiveMedicine(uid, medicine);
    set((state) => ({
      medicines: state.medicines.map((m) => (m.id === medicine.id ? medicine : m)),
    }));
    await get().refreshSchedule(uid);
  },

  async toggleCompleted(uid, medicineId) {
    const current = get().medicines.find((m) => m.id === medicineId);
    if (!current) return;
    const completed = !current.completed;
    await setMedicineCompleted(uid, medicineId, completed);
    set((state) => ({
      medicines: state.medicines.map((m) =>
        m.id === medicineId ? { ...m, completed } : m
      ),
    }));
    // Marking a dose as taken should stop its "did you take this?"
    // nags right away — missed doses, by contrast, keep using the
    // existing schedule regeneration flow (refreshSchedule, triggered
    // elsewhere) rather than anything special here.
    if (completed) {
      await cancelRemindersForMedicine(medicineId).catch(() => {});
    }
  },

  async refreshSchedule(uid) {
    const medicines = get().medicines;

    if (!medicines.length) {
      set({ schedule: [], interactions: [], safetySummary: "" });
      await saveSchedule(uid, []).catch(() => {});
      // No medicines left — remove the monthly refill reminder too.
      // (scheduleReminders() below isn't reached in this branch, so
      // there's no cancel-all step to worry about clobbering this.)
      await syncMonthlyRefillReminder(false).catch(() => {});
      return;
    }

    // Scheduling for prescription-derived medicines always happens via
    // the backend's Clinical Rules Engine — never computed on-device.
    // Manually-added medicines with their own explicit recurrence/times
    // are still included in this call (their interactions and safety
    // summary genuinely benefit from being analyzed alongside every
    // other medicine), but their SCHEDULE entry below is replaced with
    // one built directly from what the person actually chose, rather
    // than the AI's best guess at a frequency it was never given.
    const result = await generateSchedule(
      medicines.map((m) => ({
        id: m.id,
        name: m.name,
        generic: m.generic,
        frequency: m.frequency,
        instructions: m.instructions,
      }))
    );

    const manuallyScheduledIds = new Set(
      medicines.filter((m) => m.manualSchedule).map((m) => m.id)
    );
    const aiScheduleForNonManual = result.schedule.filter(
      (entry) => !manuallyScheduledIds.has(entry.medicationId)
    );
    const manualEntries = medicines
      .filter((m) => m.manualSchedule)
      .map(buildManualScheduleEntry);
    const mergedSchedule = [...aiScheduleForNonManual, ...manualEntries];

    set({
      schedule: mergedSchedule,
      interactions: result.interactions,
      safetySummary: result.safetySummary,
    });

    await saveSchedule(uid, mergedSchedule).catch(() => {});

    await scheduleReminders(medicines, mergedSchedule);

    // Runs after scheduleReminders() specifically — that function
    // cancels every currently-scheduled notification before
    // rescheduling per-dose reminders, which would otherwise wipe out
    // the refill reminder if this ran first.
    await syncMonthlyRefillReminder(true).catch(() => {});
  },

  clear() {
    set({ medicines: [], schedule: [], interactions: [], safetySummary: "" });
  },
}));
