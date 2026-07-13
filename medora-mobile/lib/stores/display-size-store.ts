import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';

export type DisplaySize = 'small' | 'medium' | 'large' | 'xlarge';

const STORAGE_KEY = 'medora-display-size';

/**
 * Multiplier applied to the baseline ("medium") font size of reading
 * content. Medora is designed with senior citizens in mind, so the
 * range is generous enough that "Extra Large" makes a real difference
 * — while still only touching content explicitly called out as
 * "reading content" (medicine names/dosage/instructions, safety
 * summaries, schedule and reminder text, interaction warnings, OCR
 * review text, history medicine titles). Navigation, icons, buttons,
 * chips, and small metadata intentionally never scale, so the app's
 * chrome stays exactly as designed at every setting.
 */
const SCALE_FACTORS: Record<DisplaySize, number> = {
  small: 0.9,
  medium: 1,
  large: 1.25,
  xlarge: 1.5,
};

export const DISPLAY_SIZE_LABELS: Record<DisplaySize, string> = {
  small: 'Small',
  medium: 'Medium',
  large: 'Large',
  xlarge: 'Extra Large',
};

interface DisplaySizeState {
  size: DisplaySize;
  isHydrated: boolean;
  scale: number;
  setSize: (size: DisplaySize) => void;
  hydrate: () => Promise<void>;
}

export const useDisplaySizeStore = create<DisplaySizeState>((set) => ({
  size: 'medium',
  isHydrated: false,
  scale: SCALE_FACTORS.medium,

  setSize: (size) => {
    set({ size, scale: SCALE_FACTORS[size] });
    AsyncStorage.setItem(STORAGE_KEY, size).catch(() => {});
  },

  hydrate: async () => {
    try {
      const stored = await AsyncStorage.getItem(STORAGE_KEY);
      if (stored === 'small' || stored === 'medium' || stored === 'large' || stored === 'xlarge') {
        set({ size: stored, scale: SCALE_FACTORS[stored] });
      }
    } catch {
      // Fall back to the medium default — never block app startup on this.
    } finally {
      set({ isHydrated: true });
    }
  },
}));
