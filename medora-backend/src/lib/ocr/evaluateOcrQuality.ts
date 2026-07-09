import "server-only";

/**
 * Decides whether Tesseract's output on a given photo is trustworthy
 * enough to keep using, or whether this is likely a handwritten (or
 * otherwise illegible-to-Tesseract) prescription that needs the Vision
 * fallback in src/lib/ai/visionExtraction.ts instead.
 *
 * WHY multiple signals, not one: Tesseract failure on handwriting
 * doesn't look like any single thing — sometimes it produces almost no
 * text at all, sometimes it produces a normal-looking *amount* of text
 * that's actually gibberish, sometimes it reads a few real words
 * (headers, printed letterhead) but none of the handwritten medicine
 * lines. Any one metric alone (e.g. "text too short") would miss most
 * of these. Each signal below is a plain boolean; quality is judged bad
 * if enough of them fire, not if any single one does — this is the
 * same "combine several independent signals, don't gate on one"
 * approach already used for medicine-match confidence
 * (src/lib/drugDatabase/lookup.ts) and heuristic-candidate confidence
 * (src/lib/ai/heuristicExtraction.ts).
 */

export interface OcrQualitySignals {
  tooShort: boolean;
  tooFewValidWords: boolean;
  tooMuchGibberish: boolean;
  repeatedNonsenseTokens: boolean;
  noMedicineBlocksFound: boolean;
}

export interface OcrQualityResult {
  isGoodQuality: boolean;
  /** How many of the five signals fired — 0 is great, 5 is certainly bad. */
  badSignalCount: number;
  signals: OcrQualitySignals;
}

// A word Tesseract can plausibly have read correctly: letters (allowing
// one or two OCR-typical digit substitutions doesn't need special-casing
// here, since this is a coarse quality signal, not per-word validation).
const VALID_WORD_PATTERN = /^[a-zA-Z]{2,}$/;

// Any character that is not a letter, digit, or ordinary punctuation/
// whitespace a real prescription could contain. A high proportion of
// these is a strong sign of misrecognized handwriting (Tesseract often
// emits stray symbols — |, ~, ¢, §, etc. — when it can't find real
// glyphs to match).
const GIBBERISH_CHAR_PATTERN = /[^a-zA-Z0-9\s.,/:\-()%]/g;

/** Fires when Tesseract gets stuck outputting the same short token over and over — a classic misrecognition loop on illegible strokes. */
function hasRepeatedNonsenseTokens(tokens: string[]): boolean {
  if (tokens.length < 6) return false;

  const counts = new Map<string, number>();
  for (const token of tokens) {
    if (token.length > 4) continue; // long repeated words (e.g. a real repeated header) aren't this failure mode
    counts.set(token, (counts.get(token) ?? 0) + 1);
  }

  for (const count of counts.values()) {
    if (count >= 5 && count / tokens.length > 0.25) return true;
  }
  return false;
}

/**
 * @param text raw Tesseract output
 * @param medicineBlockCount how many candidate medicine blocks heuristicExtract() found in that text
 */
export function evaluateOcrQuality(text: string, medicineBlockCount: number): OcrQualityResult {
  const trimmed = text.trim();
  const tokens = trimmed.split(/\s+/).filter(Boolean);
  const gibberishMatches = trimmed.match(GIBBERISH_CHAR_PATTERN) ?? [];

  const validWordCount = tokens.filter((t) => VALID_WORD_PATTERN.test(t)).length;
  const validWordRatio = tokens.length > 0 ? validWordCount / tokens.length : 0;
  const gibberishRatio = trimmed.length > 0 ? gibberishMatches.length / trimmed.length : 0;

  const signals: OcrQualitySignals = {
    tooShort: trimmed.length < 25,
    tooFewValidWords: tokens.length >= 4 && validWordRatio < 0.35,
    tooMuchGibberish: trimmed.length >= 10 && gibberishRatio > 0.15,
    repeatedNonsenseTokens: hasRepeatedNonsenseTokens(tokens),
    // A real printed prescription of any reasonable length almost
    // always yields at least one dosage-form-prefixed block; text this
    // long finding none is a strong sign the meaningful lines were
    // misread beyond recognition rather than that there's simply
    // nothing to find. Lowered from 60 to 35 characters after finding
    // a gap where moderately-garbled handwriting OCR (25-60 chars,
    // not short enough to auto-trigger `tooShort`, not gibberish-heavy
    // enough to trip `tooMuchGibberish`) was slipping through as
    // "good quality" and skipping the Vision fallback entirely.
    noMedicineBlocksFound: trimmed.length > 35 && medicineBlockCount === 0,
  };

  const badSignalCount = Object.values(signals).filter(Boolean).length;

  // `tooShort` and `noMedicineBlocksFound` are each treated as an
  // automatic trigger on their own rather than needing a second signal
  // to corroborate them: text this minimal cannot contain a real
  // prescription regardless of what else is true, and a decent amount
  // of text finding literally zero medicine candidates is exactly the
  // "returned zero medicines" failure mode this fallback exists to
  // rescue — worst case, Vision also finds nothing and the same
  // friendly "no medicines detected" response still applies, so there
  // is no harm in trying. Everything else needs two independent
  // signals together before being treated as bad quality.
  const isGoodQuality = !signals.tooShort && !signals.noMedicineBlocksFound && badSignalCount < 2;

  return { isGoodQuality, badSignalCount, signals };
}
