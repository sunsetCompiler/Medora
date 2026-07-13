import { create } from "zustand";
import { getPrescriptionHistory, type PrescriptionRecord } from "@/lib/firebase/firestore";

interface PrescriptionHistoryState {
  records: PrescriptionRecord[];
  isLoading: boolean;
  load: (uid: string) => Promise<void>;
  /** Removes a record from the in-memory list immediately, without waiting on a refetch. */
  removeRecord: (id: string) => void;
  clear: () => void;
}

/**
 * Shared across the History list and the prescription detail screen so
 * a deletion feels instant: history/[id].tsx calls removeRecord()
 * right after a successful delete, updating the list the History tab
 * reads from before it's even back on screen — rather than relying
 * solely on a refetch-on-focus, which would still show the deleted
 * card for a moment while the network request is in flight.
 * history.tsx's useFocusEffect still calls load() on every focus too,
 * as the source of truth reconciliation (e.g. if a prescription was
 * added or removed from another device).
 */
export const usePrescriptionHistoryStore = create<PrescriptionHistoryState>((set) => ({
  records: [],
  isLoading: false,

  async load(uid) {
    set({ isLoading: true });
    try {
      const records = await getPrescriptionHistory(uid);
      set({ records });
    } finally {
      set({ isLoading: false });
    }
  },

  removeRecord(id) {
    set((state) => ({ records: state.records.filter((r) => r.id !== id) }));
  },

  clear() {
    set({ records: [], isLoading: false });
  },
}));
