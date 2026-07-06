import "server-only";

import fs from "node:fs";
import path from "node:path";

import { normalizeOCRText } from "@/lib/ocr/normalizeOCRText";
import { levenshteinSimilarity } from "@/lib/matching/levenshtein";

/**
 * This module touches a ~250,000 row medicine dataset. It is marked
 * "server-only" on purpose: importing it from a "use client" component
 * would ship the entire dataset to the browser. Only call this from
 * Route Handlers (src/app/api/**) or Server Components.
 *
 * Retrieval strategy: rather than building one big fuzzy-search index
 * over all ~250k rows per server process (slow to construct, memory
 * heavy), we look up a bounded candidate set via a precomputed word
 * token index (see scripts/build_medicine_database.py), then do exact
 * Levenshtein scoring only over that small shortlist. This stays fast
 * and cheap regardless of dataset size.
 *
 * The dataset is loaded with fs.readFileSync at runtime (once, cached
 * in module scope) rather than a static `import ... from "*.json"`.
 * A static import forces webpack to parse the multi-MB file into an
 * AST at build time, which can run the build out of memory.
 */

export interface MedicineRecord {
  id: string;
  name: string;
  manufacturer: string;
  packSize: string;
  generic: string[];
  strengths: string[];
  discontinued: boolean;
}

export interface ScoredMedicine {
  medicine: MedicineRecord;
  confidence: number; // 0..100
  reason: string;
}

const DATA_DIR = path.join(process.cwd(), "data", "processed");
const MAX_CANDIDATES = 200;

let cachedIndex: Record<string, MedicineRecord> | null = null;
let cachedNames: Record<string, string[]> | null = null;
let cachedTokens: Record<string, string[]> | null = null;

function readJSON<T>(filename: string): T {
  const raw = fs.readFileSync(path.join(DATA_DIR, filename), "utf-8");
  return JSON.parse(raw) as T;
}

function getIndex(): Record<string, MedicineRecord> {
  if (!cachedIndex) cachedIndex = readJSON("medicine-index.json");
  return cachedIndex!;
}

function getNames(): Record<string, string[]> {
  if (!cachedNames) cachedNames = readJSON("medicine-names.json");
  return cachedNames!;
}

function getTokens(): Record<string, string[]> {
  if (!cachedTokens) cachedTokens = readJSON("medicine-tokens.json");
  return cachedTokens!;
}

function tokenize(normalized: string): string[] {
  return normalized.split(" ").filter((t) => t.length >= 3 && !/^\d+$/.test(t));
}

function bigrams(s: string): Set<string> {
  const set = new Set<string>();
  for (let i = 0; i < s.length - 1; i++) set.add(s.slice(i, i + 2));
  return set;
}

function diceCoefficient(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let overlap = 0;
  for (const gram of a) if (b.has(gram)) overlap++;
  return (2 * overlap) / (a.size + b.size);
}

/**
 * Last-resort fallback when the token index finds nothing — typically
 * a genuine OCR typo that never made it through AI spell-correction
 * (e.g. running with the no-API-key heuristic extractor). Does one
 * bounded linear pass over individual word tokens (not full multi-word
 * names, which would dilute the bigram overlap score) using a cheap
 * bigram overlap score to shortlist candidate words, whose medicines
 * are then precisely Levenshtein-ranked like everything else. Only
 * runs on the miss path, so the common (token-hit) case stays fast.
 */
function fuzzyFallbackIds(normalized: string, limit: number): string[] {
  const tokens = getTokens();
  const queryWords = tokenize(normalized);
  if (!queryWords.length) return [];

  const queryGrams = queryWords.map((w) => ({ word: w, grams: bigrams(w) }));

  const scored: Array<{ token: string; score: number }> = [];

  for (const token in tokens) {
    let best = 0;
    for (const { grams } of queryGrams) {
      const score = diceCoefficient(grams, bigrams(token));
      if (score > best) best = score;
    }
    if (best > 0.5) scored.push({ token, score: best });
  }

  scored.sort((a, b) => b.score - a.score);

  const ids: string[] = [];
  for (const { token } of scored.slice(0, 8)) {
    for (const id of tokens[token]) {
      ids.push(id);
      if (ids.length >= MAX_CANDIDATES) break;
    }
    if (ids.length >= MAX_CANDIDATES) break;
  }

  return ids.slice(0, limit * 20);
}

/**
 * Returns a bounded shortlist of plausible candidates for a free-text
 * query, using exact name matches first, then the word-token index.
 * This never scans the full dataset unless both of those come up
 * empty, in which case fuzzyFallbackIds() runs a single bounded pass.
 */
function getCandidateIds(normalized: string): string[] {
  const names = getNames();
  const tokens = getTokens();
  const ids = new Set<string>();

  if (names[normalized]) {
    for (const id of names[normalized]) ids.add(id);
  }

  for (const token of tokenize(normalized)) {
    const bucket = tokens[token];
    if (!bucket) continue;
    for (const id of bucket) {
      ids.add(id);
      if (ids.size >= MAX_CANDIDATES) break;
    }
    if (ids.size >= MAX_CANDIDATES) break;
  }

  if (!ids.size) {
    for (const id of fuzzyFallbackIds(normalized, 10)) ids.add(id);
  }

  return [...ids];
}

/**
 * Bounded, Levenshtein-ranked search. Returns up to `limit` closest
 * medicines for a free-text query (name or generic ingredient).
 */
export function searchMedicines(query: string, limit = 10): MedicineRecord[] {
  if (!query.trim()) return [];

  const index = getIndex();
  const normalized = normalizeOCRText(query);
  const candidateIds = getCandidateIds(normalized);

  if (!candidateIds.length) return [];

  const ranked = candidateIds
    .map((id) => index[id])
    .filter((record): record is MedicineRecord => Boolean(record))
    .map((record) => ({
      record,
      similarity: Math.max(
        levenshteinSimilarity(normalized, normalizeOCRText(record.name)),
        ...record.generic.map((g) =>
          levenshteinSimilarity(normalized, normalizeOCRText(g))
        ),
        0
      ),
    }))
    .sort((a, b) => b.similarity - a.similarity);

  return ranked.slice(0, limit).map((r) => r.record);
}

export function lookupMedicine(query: string): MedicineRecord | null {
  const medicines = searchMedicines(query, 1);
  return medicines.length ? medicines[0] : null;
}

/** What the AI extraction step hands us for a single detected line item. */
export interface ExtractionHint {
  name: string;
  strength?: string;
  manufacturerHint?: string;
  aiConfidence?: number; // 0..1, how sure the AI was about this line
}

function strengthTokens(text: string): string[] {
  return (text.match(/\d+(\.\d+)?\s*(mg|ml|mcg|g|iu)/gi) ?? []).map((t) =>
    t.replace(/\s+/g, "").toLowerCase()
  );
}

/**
 * Combines several independent signals into one confidence score:
 *  - name similarity (Levenshtein, case/space normalized)
 *  - manufacturer hint similarity (if the AI/OCR text mentioned one)
 *  - strength/dosage match against the medicine's known compositions
 *  - the AI's own confidence in having read that line correctly
 */
export function scoreCandidates(
  hint: ExtractionHint,
  candidates: MedicineRecord[]
): ScoredMedicine[] {
  const queryNorm = normalizeOCRText(hint.name);
  const queryStrengths = strengthTokens(hint.strength ?? hint.name);

  const scored = candidates.map((medicine) => {
    const nameNorm = normalizeOCRText(medicine.name);
    const nameSim = levenshteinSimilarity(queryNorm, nameNorm);

    const genericSim = medicine.generic.length
      ? Math.max(
          ...medicine.generic.map((g) =>
            levenshteinSimilarity(queryNorm, normalizeOCRText(g))
          )
        )
      : 0;

    const nameScore = Math.max(nameSim, genericSim * 0.9);

    const medicineStrengths = medicine.strengths.map((s) =>
      s.replace(/\s+/g, "").toLowerCase()
    );
    const strengthScore =
      queryStrengths.length === 0
        ? 0.3 // neutral-low: absence of info shouldn't look like a confirmed match
        : queryStrengths.some((s) => medicineStrengths.includes(s))
        ? 1
        : 0.1;

    const manufacturerScore = hint.manufacturerHint
      ? levenshteinSimilarity(
          normalizeOCRText(hint.manufacturerHint),
          normalizeOCRText(medicine.manufacturer)
        )
      : 0.3; // neutral-low when we have no manufacturer hint

    const aiConfidence = hint.aiConfidence ?? 0.7;

    const combined =
      nameScore * 0.6 +
      strengthScore * 0.15 +
      manufacturerScore * 0.1 +
      aiConfidence * 0.15;

    const reasonParts: string[] = [];
    if (nameSim >= genericSim) {
      reasonParts.push(
        nameSim > 0.85
          ? "Name closely matches the scanned text"
          : "Closest name match available in the database"
      );
    } else {
      reasonParts.push("Matched by active ingredient (generic composition)");
    }
    if (strengthScore === 1) reasonParts.push("dosage strength confirmed");
    if (medicine.discontinued) reasonParts.push("note: marked discontinued");

    return {
      medicine,
      confidence: Math.round(Math.min(1, Math.max(0, combined)) * 100),
      reason: reasonParts.join(", "),
    };
  });

  return scored.sort((a, b) => b.confidence - a.confidence);
}

/** One-shot helper: retrieve candidates for a hint and score them. */
export function findBestMatch(
  hint: ExtractionHint,
  limit = 8
): ScoredMedicine[] {
  const candidates = searchMedicines(hint.name, limit);
  if (!candidates.length) return [];
  return scoreCandidates(hint, candidates);
}
