import "server-only";

import fs from "fs";
import path from "path";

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
let cachedTokenBigrams: Map<string, Set<string>> | null = null;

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

/**
 * Bigram sets for every one of the ~120k unique tokens in the dataset,
 * computed once and reused. fuzzyFallbackIds() previously recomputed
 * bigrams(token) — allocating a new Set and walking every character —
 * for every token, on every single fallback call. Profiling showed the
 * fallback path costing ~800ms per call with that recomputation; moving
 * it here (paid once, at first use) is what gets fallback lookups under
 * the 500ms database-lookup budget.
 */
function getTokenBigrams(): Map<string, Set<string>> {
  if (!cachedTokenBigrams) {
    const tokens = getTokens();
    cachedTokenBigrams = new Map();
    for (const token in tokens) {
      cachedTokenBigrams.set(token, bigrams(token));
    }
  }
  return cachedTokenBigrams;
}

/**
 * Forces all dataset files to load, parse, and (for the fuzzy-fallback
 * bigram index) precompute now. Parsing the ~250k-row dataset
 * (medicine-index.json alone is ~50MB) measured ~1.9s combined in
 * profiling — fine as a one-time cost, but if it happens lazily on
 * whichever request is unlucky enough to be first, that request pays
 * the full cost on top of everything else. Call this eagerly at server
 * startup (see the README note in this file's module docblock) so real
 * user requests hit an already-warm, in-memory cache.
 */
export function warmUp(): void {
  getIndex();
  getNames();
  getTokenBigrams(); // also populates getTokens()'s cache as a side effect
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
  const tokenBigrams = getTokenBigrams();
  const queryWords = tokenize(normalized);
  if (!queryWords.length) return [];

  const queryGrams = queryWords.map((w) => ({ word: w, grams: bigrams(w) }));

  const scored: Array<{ token: string; score: number }> = [];

  for (const token in tokens) {
    const tokenGrams = tokenBigrams.get(token)!;
    let best = 0;
    for (const { grams } of queryGrams) {
      const score = diceCoefficient(grams, tokenGrams);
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
    .map((record) => {
      const nameNorm = stripTrailingCatalogWords(normalizeOCRText(record.name));
      return {
        record,
        similarity: Math.max(
          levenshteinSimilarity(normalized, nameNorm),
          firstWordSimilarity(normalized, nameNorm),
          ...record.generic.map((g) =>
            levenshteinSimilarity(normalized, stripTrailingCatalogWords(normalizeOCRText(g)))
          ),
          0
        ),
      };
    })
    .sort((a, b) => b.similarity - a.similarity);

  return ranked.slice(0, limit).map((r) => r.record);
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
 * Words the DATABASE tacks onto the end of a product name to describe
 * its pack/dosage form ("Benadryl Syrup", "Augmentin 625 Duo Tablet",
 * "Pantocid DSR Capsule") that essentially never appear in what OCR/AI
 * extraction hands us as the medicine's name (the extraction pipeline
 * strips a LEADING dosage-form word like "Tab"/"Syp" off the OCR line,
 * see heuristicExtraction.ts — it was never expecting a TRAILING one
 * from the database side).
 *
 * THIS IS THE FIX for the regression where printed prescriptions
 * stopped matching: comparing an extracted name straight against the
 * database's full catalog name systematically under-scores exactly
 * this case. A short query like "Benadryl" (8 chars) against "Benadryl
 * Syrup" (14 chars) loses ~6 characters of pure suffix out of a 14-
 * character comparison — similarity ~0.57, below the 0.6 floor even
 * before any bonus. A longer query like "Augmentin 625 Duo" against
 * "Augmentin 625 Duo Tablet" loses the same kind of suffix but out of
 * a much longer string, so the relative damage is smaller and it still
 * (barely) scores high enough — which is exactly the "first one works,
 * the rest don't" pattern this was reported as. The fix is symmetric
 * and content-neutral: strip these known catalog/pack words off the
 * END of the database name before comparing, for every candidate,
 * always — never touching anything that's actually part of a brand
 * name (formulation markers like "DSR", "SR", "XR" are deliberately
 * NOT in this list, since those can distinguish genuinely different
 * products, not just describe packaging).
 */
const TRAILING_CATALOG_WORDS = new Set([
  "tablet",
  "tablets",
  "capsule",
  "capsules",
  "syrup",
  "syrups",
  "suspension",
  "injection",
  "injections",
  "cream",
  "ointment",
  "lotion",
  "gel",
  "spray",
  "drops",
  "drop",
  "powder",
  "solution",
  "oral",
]);

function stripTrailingCatalogWords(normalized: string): string {
  const words = normalized.split(" ").filter(Boolean);
  while (words.length > 1 && TRAILING_CATALOG_WORDS.has(words[words.length - 1])) {
    words.pop();
  }
  return words.join(" ");
}

/**
 * Compares a query against just the FIRST word of a (catalog-stripped)
 * candidate name, in addition to the full name. This is what lets a
 * short, typo'd, brand-name-only query — e.g. "Augmentn" typed or
 * OCR'd with no strength/combination info attached — still find
 * "Augmentin 625 Duo" instead of losing to something like "Augmentox"
 * that happens to be a closer match to the FULL string simply because
 * it's shorter and doesn't have extra strength/combo tokens diluting
 * the comparison. Damped by 0.95 so a genuine identical full-name
 * match still always outranks a first-word-only match — this only
 * rescues cases the full-string comparison would otherwise miss, never
 * demotes a better full match.
 */
function firstWordSimilarity(query: string, candidateNorm: string): number {
  const firstWord = candidateNorm.split(" ")[0];
  if (!firstWord || firstWord.length < 3) return 0;
  return levenshteinSimilarity(query, firstWord) * 0.95;
}

/**
 * Combines several independent signals into one confidence score,
 * expressed in fixed tiers so callers (and users) get a consistent,
 * predictable meaning for a given number rather than an opaque blend:
 *
 *   99  exact database match (name or generic, normalized, identical)
 *   95  excellent fuzzy match (trivial formatting/spacing differences)
 *   85  minor OCR typo (a handful of character-level errors)
 *   45  weak/borderline match — surfaced for visibility, but always
 *       under MIN_MATCH_CONFIDENCE (60, see the search route) so it is
 *       never auto-accepted
 *    0  rejected outright — too different to be the same product
 *
 * A confirmed strength conflict (e.g. matching "Dolo 650" text against
 * a "Dolo 500" record, where both have known strengths that don't
 * overlap) demotes the tier by one full step rather than a token point
 * deduction — this is precisely the "incorrect substitution" pattern
 * that must never be silently smoothed over by a good name match.
 */
export function scoreCandidates(
  hint: ExtractionHint,
  candidates: MedicineRecord[]
): ScoredMedicine[] {
  const queryNorm = normalizeOCRText(hint.name);
  const queryStrengths = strengthTokens(hint.strength ?? hint.name);

  const scored = candidates.map((medicine) => {
    const nameNorm = stripTrailingCatalogWords(normalizeOCRText(medicine.name));
    const nameSim = Math.max(
      levenshteinSimilarity(queryNorm, nameNorm),
      firstWordSimilarity(queryNorm, nameNorm)
    );

    const genericSim = medicine.generic.length
      ? Math.max(
          ...medicine.generic.map((g) =>
            levenshteinSimilarity(queryNorm, stripTrailingCatalogWords(normalizeOCRText(g)))
          )
        )
      : 0;
    const matchedByGeneric = genericSim > nameSim;

    const startsWithBonus =
      queryNorm.length >= 3 && (nameNorm.startsWith(queryNorm) || queryNorm.startsWith(nameNorm))
        ? 0.05
        : 0;

    const bestSim = Math.min(1, Math.max(nameSim, genericSim * 0.92) + startsWithBonus);

    if (bestSim < 0.6) {
      return {
        medicine,
        confidence: 0,
        reason: "No confident match — name is too different from anything in the database.",
      };
    }

    const medicineStrengths = medicine.strengths.map((s) => s.replace(/\s+/g, "").toLowerCase());
    const hasStrengthInfo = queryStrengths.length > 0 && medicineStrengths.length > 0;
    const strengthMatches = hasStrengthInfo && queryStrengths.some((s) => medicineStrengths.includes(s));
    const strengthConflict = hasStrengthInfo && !strengthMatches;

    const manufacturerSim = hint.manufacturerHint
      ? levenshteinSimilarity(
          normalizeOCRText(hint.manufacturerHint),
          normalizeOCRText(medicine.manufacturer)
        )
      : null;
    const aiConfidence = hint.aiConfidence ?? 0.7;

    let tier: 99 | 95 | 85 | 45;
    if (bestSim >= 0.985) tier = 99;
    else if (bestSim >= 0.9) tier = 95;
    else if (bestSim >= 0.75) tier = 85;
    else tier = 45;

    if (strengthConflict) {
      if (tier === 99 || tier === 95) tier = 85;
      else if (tier === 85) tier = 45;
      // tier 45 is already the floor short of outright rejection.
    }

    let confidence: number = tier;
    if (strengthMatches) confidence = Math.min(99, confidence + 2);
    if (manufacturerSim !== null) confidence += Math.round((manufacturerSim - 0.5) * 4);
    confidence += Math.round((aiConfidence - 0.7) * 6);
    confidence = Math.max(0, Math.min(99, confidence));

    const reasonParts: string[] = [];
    if (tier === 99) reasonParts.push("Exact match in the database");
    else if (matchedByGeneric) reasonParts.push("Matched by active ingredient (generic composition)");
    else if (tier === 95) reasonParts.push("Excellent match — only minor formatting differences");
    else if (tier === 85) reasonParts.push("Likely match after correcting a small OCR typo");
    else reasonParts.push("Weak match — name only partially resembles this product");

    if (strengthMatches) reasonParts.push("dosage strength confirmed");
    if (strengthConflict) reasonParts.push("dosage strength does not match — verify before accepting");
    if (medicine.discontinued) reasonParts.push("note: marked discontinued");

    return { medicine, confidence, reason: reasonParts.join(", ") };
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
