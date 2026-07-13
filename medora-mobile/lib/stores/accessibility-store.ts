import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_KEY = 'medora-accessibility-mode';

interface AccessibilityState {
  isEnabled: boolean;
  isHydrated: boolean;
  hydrate: () => Promise<void>;
  setEnabled: (enabled: boolean) => void;
}

/**
 * One toggle, applied consistently by the shared components every
 * screen already uses (Button, Card — see those files) rather than by
 * touching each screen individually: larger touch targets and padding,
 * plus higher-contrast text/border colors. Distinct from the "Aa"
 * Display Size menu, which only scales specific reading-content font
 * sizes — this affects layout density and contrast everywhere, for
 * people who want a simpler, bolder interface rather than just bigger
 * text on the same cramped layout.
 */
export const useAccessibilityStore = create<AccessibilityState>((set) => ({
  isEnabled: false,
  isHydrated: false,

  async hydrate() {
    try {
      const stored = await AsyncStorage.getItem(STORAGE_KEY);
      set({ isEnabled: stored === 'true' });
    } catch {
      // Default (off) is a fine fallback.
    } finally {
      set({ isHydrated: true });
    }
  },

  setEnabled(enabled) {
    set({ isEnabled: enabled });
    AsyncStorage.setItem(STORAGE_KEY, String(enabled)).catch(() => {});
  },
}));
