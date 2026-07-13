import { create } from "zustand";
import * as Crypto from "expo-crypto";
import type { MatchResult, ExtractedPrescriptionMeta } from "@/lib/api/types";

export interface ReviewDraftItem {
  id: string; // local draft id, stable across edits
  match: MatchResult;
}

interface UploadDraftState {
  imageUri: string | null;
  ocrText: string;
  meta: ExtractedPrescriptionMeta;
  items: ReviewDraftItem[];

  setImage: (uri: string) => void;
  setExtraction: (ocrText: string, meta: ExtractedPrescriptionMeta) => void;
  setMatches: (matches: MatchResult[]) => void;
  updateItem: (id: string, update: Partial<MatchResult>) => void;
  removeItem: (id: string) => void;
  addBlankItem: () => string;
  reset: () => void;
}

export const useUploadDraftStore = create<UploadDraftState>((set) => ({
  imageUri: null,
  ocrText: "",
  meta: {},
  items: [],

  setImage: (uri) => set({ imageUri: uri }),

  setExtraction: (ocrText, meta) => set({ ocrText, meta }),

  setMatches: (matches) =>
  set({
    items: matches.map((match) => ({
      id: Crypto.randomUUID(),
      match,
    })),
  }),

  updateItem: (id, update) =>
    set((state) => ({
      items: state.items.map((item) =>
        item.id === id ? { ...item, match: { ...item.match, ...update } } : item
      ),
    })),

  removeItem: (id) =>
    set((state) => ({ items: state.items.filter((item) => item.id !== id) })),

  addBlankItem: () => {
    const id = Crypto.randomUUID();
    set((state) => ({
      items: [
        ...state.items,
        {
          id,
          match: {
            query: { name: "", confidence: 1 },
            medicine: {
              id: Crypto.randomUUID(),
              name: "",
              manufacturer: "",
              packSize: "",
              generic: [],
              strengths: [],
              discontinued: false,
            },
            confidence: 100,
            reason: "Manually added",
          },
        },
      ],
    }));
    return id;
  },

  reset: () => set({ imageUri: null, ocrText: "", meta: {}, items: [] }),
}));
