"use client";

import type { ExtractedMedicineLine, ExtractedPrescriptionMeta } from "@/lib/ai/types";

export interface DetectedMedicineMatch {
  id: string;
  name: string;
  manufacturer: string;
  generic: string[];
}

export interface DetectedMedicine {
  originalText: string;
  medicine: DetectedMedicineMatch;
  confidence: number;
  reason: string;

  // Carried through from AI extraction so the review page can prefill them.
  dosage?: string;
  frequency?: string;
  duration?: string;
  instructions?: string;
}

interface ExtractResponse {
  lines: ExtractedMedicineLine[];
  usedAI: boolean;
  meta?: ExtractedPrescriptionMeta;
  error?: string;
}

interface SearchResponse {
  results: Array<{
    query: ExtractedMedicineLine;
    medicine: DetectedMedicineMatch | null;
    confidence: number;
    reason: string;
  }>;
  error?: string;
}

/**
 * Step 1 of the pipeline: AI (or heuristic fallback) turns raw OCR
 * text into structured medicine line items, tolerant of OCR mistakes,
 * plus any doctor/clinic/diagnosis metadata clearly present in the
 * text. The AI model lives server-side only (src/lib/ai), nothing
 * ships to the browser bundle.
 */
export async function extractMedicineLines(ocrText: string): Promise<{
  lines: ExtractedMedicineLine[];
  meta: ExtractedPrescriptionMeta;
}> {
  const res = await fetch("/api/extract-medicines", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ocrText }),
  });

  if (!res.ok) {
    throw new Error("Could not read medicines from the prescription text.");
  }

  const { lines, meta }: ExtractResponse = await res.json();
  return { lines, meta: meta ?? {} };
}

/**
 * Step 2 of the pipeline: each extracted line item is matched against
 * the ~250k medicine database and scored. The dataset lives server-side
 * only (src/lib/drugDatabase), nothing ships to the browser bundle.
 */
export async function matchMedicineLines(
  lines: ExtractedMedicineLine[]
): Promise<DetectedMedicine[]> {
  if (!lines.length) return [];

  const res = await fetch("/api/medicines/search", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ items: lines }),
  });

  if (!res.ok) {
    throw new Error("Could not match medicines against the database.");
  }

  const { results }: SearchResponse = await res.json();

  const detected: DetectedMedicine[] = results
    .filter((result) => result.medicine !== null)
    .map((result) => ({
      originalText: result.query.name,
      medicine: result.medicine as DetectedMedicineMatch,
      confidence: result.confidence,
      reason: result.reason,
      dosage: result.query.dosage,
      frequency: result.query.frequency,
      duration: result.query.duration,
      instructions: result.query.instructions,
    }));

  return detected.sort((a, b) => b.confidence - a.confidence);
}

/** Convenience wrapper running both steps back to back. */
export async function findMedicines(
  ocrText: string
): Promise<DetectedMedicine[]> {
  const { lines } = await extractMedicineLines(ocrText);
  return matchMedicineLines(lines);
}
