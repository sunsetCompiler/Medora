import type { MedicationSchedule } from "@/lib/scheduling/types";

export interface HistoryMedicine {
  name: string;
  manufacturer: string;
  generic: string[];
  dosage: string;
  frequency: string;
  duration?: string;
  instructions: string;
  confidence: number;
  reason: string;
}

export interface PrescriptionRecord {
  id: string;
  uploadedAt: string; // ISO date

  /**
   * A downscaled, compressed JPEG preview — NOT the full-resolution
   * original. This app stores everything in localStorage (no backend
   * or cloud storage), which has a hard quota of a few MB per origin;
   * keeping full-resolution photos would exhaust that after just a
   * handful of uploads and could break the app for everything else
   * that uses localStorage (medications, review drafts, login).
   */
  thumbnailDataUrl?: string;

  ocrText: string;
  doctorName?: string;
  clinicName?: string;
  diagnosis?: string;

  medicines: HistoryMedicine[];
  safetySummary: string;
  schedule: MedicationSchedule[];
}

const HISTORY_KEY = "medora-prescription-history";
const MAX_RECORDS = 20;

export function getPrescriptionHistory(): PrescriptionRecord[] {
  if (typeof window === "undefined") return [];

  const raw = localStorage.getItem(HISTORY_KEY);
  if (!raw) return [];

  try {
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

export function getPrescriptionById(id: string): PrescriptionRecord | null {
  return getPrescriptionHistory().find((r) => r.id === id) ?? null;
}

export function savePrescriptionRecord(
  record: Omit<PrescriptionRecord, "id" | "uploadedAt">
): PrescriptionRecord {
  const full: PrescriptionRecord = {
    ...record,
    id: crypto.randomUUID(),
    uploadedAt: new Date().toISOString(),
  };

  const existing = getPrescriptionHistory();
  // Newest first, capped so localStorage usage doesn't grow unbounded.
  const next = [full, ...existing].slice(0, MAX_RECORDS);

  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
  } catch {
    // Quota exceeded (most likely from thumbnails) — retry once
    // without any thumbnails rather than losing the upload entirely.
    const withoutThumbnails = next.map((r) => ({
      ...r,
      thumbnailDataUrl: undefined,
    }));
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(withoutThumbnails));
    } catch {
      // Still failing — nothing more we can safely do here.
    }
  }

  return full;
}

export function deletePrescriptionRecord(id: string) {
  const next = getPrescriptionHistory().filter((r) => r.id !== id);
  localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
}
