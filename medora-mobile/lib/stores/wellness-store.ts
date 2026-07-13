import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getWellnessState, updateWellnessState } from '@/lib/firebase/firestore';
import type { MobilityLevel } from '@/lib/wellness/content';

const LOCAL_CACHE_KEY = 'medora-wellness-cache';

export type Mood = 'great' | 'good' | 'okay' | 'not-good';

interface DayCompletion {
  physical: boolean;
  brain: boolean;
}

function todayKey(date: Date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate()
  ).padStart(2, '0')}`;
}

function trimToRecentDays<T>(record: Record<string, T>, days: number): Record<string, T> {
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - days);
  const cutoffKey = todayKey(cutoff);
  return Object.fromEntries(Object.entries(record).filter(([key]) => key >= cutoffKey));
}

interface WellnessStoreState {
  isHydrated: boolean;
  mobility: MobilityLevel | null;
  /** Keyed by "yyyy-mm-dd". */
  completions: Record<string, DayCompletion>;
  /** Keyed by "yyyy-mm-dd". */
  moods: Record<string, Mood>;

  hydrate: (uid: string) => Promise<void>;
  setMobility: (uid: string, level: MobilityLevel | null) => void;
  completePhysical: (uid: string) => void;
  completeBrain: (uid: string) => void;
  setTodayMood: (uid: string, mood: Mood) => void;
  clear: () => void;
}

function persistLocalCache(state: { mobility: MobilityLevel | null; completions: Record<string, DayCompletion>; moods: Record<string, Mood> }) {
  AsyncStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify(state)).catch(() => {});
}

/**
 * Wellness data now syncs to Firestore (Priority 2 — "Synchronize...
 * Wellness progress"), with the exact same read-cache-first-then-sync
 * pattern already used by useMedicationStore/useAppointmentStore: an
 * AsyncStorage snapshot loads instantly (so the Wellness tab never
 * shows a blank state while offline or on a slow connection), then the
 * real Firestore document is fetched and becomes the source of truth
 * going forward. Every mutation writes through to both — Firestore for
 * real cross-device sync, AsyncStorage purely as the fast local cache
 * "Offline support should continue using local caching" asks for.
 */
export const useWellnessStore = create<WellnessStoreState>((set, get) => ({
  isHydrated: false,
  mobility: null,
  completions: {},
  moods: {},

  async hydrate(uid) {
    try {
      const cached = await AsyncStorage.getItem(LOCAL_CACHE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached);
        set({ mobility: parsed.mobility ?? null, completions: parsed.completions ?? {}, moods: parsed.moods ?? {} });
      }
    } catch {
      // Fine to start from Firestore alone.
    }

    try {
      const remote = await getWellnessState(uid);
      if (remote) {
        const next = {
          mobility: (remote.mobility as MobilityLevel) ?? null,
          completions: (remote.completions ?? {}) as Record<string, DayCompletion>,
          moods: (remote.moods ?? {}) as Record<string, Mood>,
        };
        set(next);
        persistLocalCache(next);
      }
    } catch {
      // Offline or not yet reachable — the local cache already hydrated above is a fine fallback.
    } finally {
      set({ isHydrated: true });
    }
  },

  setMobility(uid, level) {
    set({ mobility: level });
    const { completions, moods } = get();
    persistLocalCache({ mobility: level, completions, moods });
    updateWellnessState(uid, { mobility: level ?? undefined }).catch(() => {});
  },

  completePhysical(uid) {
    const key = todayKey();
    const next = trimToRecentDays(
      { ...get().completions, [key]: { ...get().completions[key], physical: true, brain: get().completions[key]?.brain ?? false } },
      60
    );
    set({ completions: next });
    persistLocalCache({ mobility: get().mobility, completions: next, moods: get().moods });
    updateWellnessState(uid, { completions: next }).catch(() => {});
  },

  completeBrain(uid) {
    const key = todayKey();
    const next = trimToRecentDays(
      { ...get().completions, [key]: { ...get().completions[key], brain: true, physical: get().completions[key]?.physical ?? false } },
      60
    );
    set({ completions: next });
    persistLocalCache({ mobility: get().mobility, completions: next, moods: get().moods });
    updateWellnessState(uid, { completions: next }).catch(() => {});
  },

  setTodayMood(uid, mood) {
    const key = todayKey();
    const next = trimToRecentDays({ ...get().moods, [key]: mood }, 60);
    set({ moods: next });
    persistLocalCache({ mobility: get().mobility, completions: get().completions, moods: next });
    updateWellnessState(uid, { moods: next }).catch(() => {});
  },

  clear() {
    set({ mobility: null, completions: {}, moods: {}, isHydrated: false });
    AsyncStorage.removeItem(LOCAL_CACHE_KEY).catch(() => {});
  },
}));

export function isTodayPhysicalDone(completions: Record<string, DayCompletion>): boolean {
  return Boolean(completions[todayKey()]?.physical);
}

export function isTodayBrainDone(completions: Record<string, DayCompletion>): boolean {
  return Boolean(completions[todayKey()]?.brain);
}

/** Consecutive days (ending today or yesterday) where BOTH activities were completed. */
export function getCurrentStreak(completions: Record<string, DayCompletion>): number {
  let streak = 0;
  const cursor = new Date();

  const todayDone = completions[todayKey(cursor)]?.physical && completions[todayKey(cursor)]?.brain;
  if (!todayDone) cursor.setDate(cursor.getDate() - 1);

  while (true) {
    const key = todayKey(cursor);
    const day = completions[key];
    if (day?.physical && day?.brain) {
      streak++;
      cursor.setDate(cursor.getDate() - 1);
    } else {
      break;
    }
  }
  return streak;
}

/** Fraction (0-1) of the last 7 days with both activities completed. */
export function getWeeklyCompletionRatio(completions: Record<string, DayCompletion>): number {
  let done = 0;
  const cursor = new Date();
  for (let i = 0; i < 7; i++) {
    const day = completions[todayKey(cursor)];
    if (day?.physical && day?.brain) done++;
    cursor.setDate(cursor.getDate() - 1);
  }
  return done / 7;
}
