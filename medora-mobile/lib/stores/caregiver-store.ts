import { create } from "zustand";
import * as Crypto from "expo-crypto";
import {
  getCaregivers,
  addCaregiver,
  updateCaregiver,
  deleteCaregiver,
  DEFAULT_CAREGIVER_PERMISSIONS,
  type Caregiver,
  type CaregiverPermissions,
} from "@/lib/firebase/firestore";
import { notifyAccessRevoked } from "@/lib/api/invitationsBackend";

interface CaregiverState {
  caregivers: Caregiver[];
  isLoading: boolean;
  load: (uid: string) => Promise<void>;
  add: (uid: string, caregiver: Omit<Caregiver, "id" | "permissions"> & { permissions?: CaregiverPermissions }) => Promise<void>;
  edit: (uid: string, caregiverId: string, changes: Partial<Caregiver>) => Promise<void>;
  remove: (uid: string, caregiverId: string) => Promise<void>;
  clear: () => void;
}

/**
 * The one place caregiver records are read/written from. Every field
 * here is purely local data attached to the primary user's own
 * account — there is no separate caregiver login or push mechanism
 * yet (see the Caregiver/CaregiverPermissions doc comments in
 * lib/firebase/firestore.ts), so "permissions" today only control what
 * shows in this app's own Family screen, not any real remote access.
 */
export const useCaregiverStore = create<CaregiverState>((set) => ({
  caregivers: [],
  isLoading: false,

  async load(uid) {
    set({ isLoading: true });
    try {
      const caregivers = await getCaregivers(uid);
      set({ caregivers });
    } finally {
      set({ isLoading: false });
    }
  },

  async add(uid, caregiver) {
    const full: Caregiver = {
      ...caregiver,
      id: Crypto.randomUUID(),
      permissions: caregiver.permissions ?? DEFAULT_CAREGIVER_PERMISSIONS,
    };
    await addCaregiver(uid, full);
    set((state) => ({ caregivers: [...state.caregivers, full] }));
  },

  async edit(uid, caregiverId, changes) {
    await updateCaregiver(uid, caregiverId, changes);
    set((state) => ({
      caregivers: state.caregivers.map((c) => (c.id === caregiverId ? { ...c, ...changes } : c)),
    }));
  },

  /**
   * Deleting immediately revokes access — the record itself IS the
   * access grant, and this delete is already a fully authorized
   * direct Firestore write (the patient owns this subcollection), so
   * authorization never depends on the best-effort notify below
   * succeeding or even running.
   */
  async remove(uid, caregiverId) {
    await deleteCaregiver(uid, caregiverId);
    set((state) => ({ caregivers: state.caregivers.filter((c) => c.id !== caregiverId) }));
    notifyAccessRevoked(uid, caregiverId).catch(() => {});
  },

  clear() {
    set({ caregivers: [], isLoading: false });
  },
}));
