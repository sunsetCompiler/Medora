import { apiClient, toApiError } from "./client";
import type {
  ExtractedMedicineLine,
  ExtractedPrescriptionMeta,
  MatchResult,
  MedicineRecord,
} from "./types";

/**
 * Turns raw OCR text into structured medicine line items (AI-powered
 * on the backend, tolerant of OCR mistakes). Never done on-device.
 */
export async function extractMedicineLines(ocrText: string): Promise<{
  lines: ExtractedMedicineLine[];
  meta: ExtractedPrescriptionMeta;
}> {
  try {
    const { data } = await apiClient.post<{
      lines: ExtractedMedicineLine[];
      usedAI: boolean;
      meta?: ExtractedPrescriptionMeta;
    }>("/api/extract-medicines", { ocrText });
    return { lines: data.lines, meta: data.meta ?? {} };
  } catch (error) {
    throw toApiError(error);
  }
}

/**
 * Matches extracted lines against the real medicine database on the
 * backend. Never searches medicines locally.
 */
export async function matchMedicineLines(
  items: ExtractedMedicineLine[]
): Promise<MatchResult[]> {
  if (!items.length) return [];
  try {
    const { data } = await apiClient.post<{ results: MatchResult[] }>(
      "/api/medicines/search",
      { items }
    );
    return data.results;
  } catch (error) {
    throw toApiError(error);
  }
}

/** Ad-hoc raw-text medicine search, e.g. for a "search database" field. */
export async function searchMedicines(query: string): Promise<MedicineRecord[]> {
  if (!query.trim()) return [];
  try {
    const { data } = await apiClient.get<{ results: MedicineRecord[] }>(
      "/api/medicines/search",
      { params: { q: query } }
    );
    return data.results;
  } catch (error) {
    throw toApiError(error);
  }
}
