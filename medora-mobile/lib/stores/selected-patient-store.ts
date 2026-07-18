import { create } from "zustand";
import type { CaregiverAssignment } from "@/lib/firebase/firestore";

interface SelectedPatientState {
  /** Every patient this account (as a family member/caregiver) has been granted access to. */
  assignments: CaregiverAssignment[];
  isLoading: boolean;
  /** The patient currently being viewed/chatted about — deliberately NOT persisted to disk and always reset on logout (Part 21/18: no stale patient context may survive a switch, a re-open, or a different account signing in). */
  selectedPatientUid: string | null;
  setAssignments: (assignments: CaregiverAssignment[]) => void;
  setLoading: (value: boolean) => void;
  selectPatient: (uid: string | null) => void;
  clear: () => void;
}

/**
 * Holds which linked patient a family member/caregiver is currently
 * looking at — both for the dashboard's patient selector and for the
 * chatbot's patient-scoped context (lib/assistant/buildAssistantContext.ts).
 * A single explicit `selectedPatientUid` (rather than "whichever
 * patient's screen happened to be open last") is what makes patient
 * switches unambiguous: selecting a new patient clears the old one
 * first, so a half-loaded state can never mix two patients' data.
 */
export const useSelectedPatientStore = create<SelectedPatientState>((set) => ({
  assignments: [],
  isLoading: false,
  selectedPatientUid: null,

  setAssignments(assignments) {
    set((state) => ({
      assignments,
      // If the previously-selected patient is no longer in the list
      // (relationship revoked, etc.), fall back to no selection rather
      // than silently keeping a stale uid around.
      selectedPatientUid: assignments.some((a) => a.careRecipientUid === state.selectedPatientUid)
        ? state.selectedPatientUid
        : null,
    }));
  },

  setLoading(value) {
    set({ isLoading: value });
  },

  selectPatient(uid) {
    set({ selectedPatientUid: uid });
  },

  clear() {
    set({ assignments: [], isLoading: false, selectedPatientUid: null });
  },
}));
