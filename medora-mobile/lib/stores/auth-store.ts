import { create } from "zustand";
import type { User } from "firebase/auth";
import { getUserProfile, type UserProfile } from "@/lib/firebase/firestore";
import { resolveUserRole, type UserRole } from "@/lib/types/roles";

interface AuthState {
  user: User | null;
  /** The Firestore profile doc for `user` — includes `role`. Loaded right after auth state resolves; null until then or if signed out. */
  profile: UserProfile | null;
  isInitializing: boolean;
  /** True while `profile` is being (re)loaded — lets screens avoid a flash of the wrong role's UI before the profile is known. */
  isProfileLoading: boolean;
  setUser: (user: User | null) => void;
  setInitializing: (value: boolean) => void;
  loadProfile: (uid: string) => Promise<void>;
  /** Merges local profile fields immediately after a write, so the UI reflects a role/permission change without waiting on a refetch. */
  patchProfile: (changes: Partial<UserProfile>) => void;
  /** Clears every piece of this account's state — called on sign-out so nothing about the outgoing account (including its role) can leak into whichever account signs in next on this device. */
  reset: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  profile: null,
  isInitializing: true,
  isProfileLoading: false,
  setUser: (user) => set({ user }),
  setInitializing: (value) => set({ isInitializing: value }),

  async loadProfile(uid) {
    set({ isProfileLoading: true });
    try {
      const profile = await getUserProfile(uid);
      set({ profile });
    } catch {
      set({ profile: null });
    } finally {
      set({ isProfileLoading: false });
    }
  },

  patchProfile(changes) {
    set((state) => ({ profile: state.profile ? { ...state.profile, ...changes } : state.profile }));
  },

  reset() {
    set({ user: null, profile: null, isProfileLoading: false });
  },
}));

/** The current user's role, falling back to "patient" for accounts that predate the role system or whose profile hasn't loaded yet. */
export function useUserRole(): UserRole {
  return useAuthStore((s) => resolveUserRole(s.profile?.role));
}
