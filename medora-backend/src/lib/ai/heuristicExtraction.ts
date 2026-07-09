import { normalizeOCRText } from "@/lib/ocr/normalizeOCRText";

const IGNORE_WORDS = [
  "doctor",
  "dr",
  "patient",
  "hospital",
  "clinic",
  "address",
  "phone",
  "mobile",
  "date",
  "age",
  "male",
  "female",
  "diagnosis",
  "advice",
  "follow",
  "review",
  "signature",
];

/**
 * Common prescription boilerplate that is NOT a medicine, even though
 * it often shares a line with numbers or medical-sounding words.
 * Precision matters more than recall here — a line matching any of
 * these is never treated as a medicine candidate, regardless of what
 * else is on the line.
 *
 * These now do double duty: as well as never starting a medicine
 * block, a match also ENDS whatever medicine block is currently open
 * (see heuristicExtract() below) — this is the "an Advice/Diagnosis/
 * Investigation/Follow-up section begins" boundary that stops a
 * medicine's continuation lines from bleeding into the next section.
 */
const EXCLUDE_PHRASES = [
  "avoid",
  "plenty",
  "fluids",
  "water",
  "rest well",
  "take rest",
  "complete the course",
  "complete course",
  "consult",
  "investigation",
  "diet",
  "exercise",
  "follow up",
  "follow-up",
  "review after",
  "counsel",
  "counselling",
  "vaccination",
  "known case",
  "history of",
  "c/o",
  "o/e",
  "bp ",
  "pulse",
  "temperature",
  "weight",
  "vitals",
  "next visit",
  "come again",
  "revisit",
  "report",
  "test",
  "blood",
  "urine",
  "x-ray",
  "xray",
  "scan",
  "ultrasound",
  "please",
  "note:",
  "warning",
  "caution",
  "thank you",
  "get well",
];

/**
 * Dosage-form words that begin a genuine prescription line ("Tab
 * Pantocd DSR", "Cap Augmentin 625"). Recognizing these is a strong,
 * independent signal that a line names a medicine — real advice/vitals
 * lines never start this way.
 *
 * A line matching this is what STARTS a new medicine block (see
 * heuristicExtract() below): real prescriptions describe one medicine
 * across several lines (the name, then dosage/frequency/duration/
 * instructions each on their own line), and this is the only reliable
 * signal for "a new medicine's description begins here" as opposed to
 * "this is a continuation line belonging to the previous medicine."
 * Matched only at the very start of a line, and always stripped back
 * out before the medicine-name guess is built, since the medicine
 * matcher/database — not this heuristic and not Anthropic — is what
 * resolves the actual product.
 */
const DOSAGE_FORM_PATTERN =
  /^\s*(tabs?|tablets?|caps?|capsules?|syps?|syrups?|inj|injections?|creams?|ointments?|drops?|inhalers?|rotacaps?)\b\.?\s*/i;

/**
 * Frequency abbreviations standard on Indian/UK-style prescriptions.
 * Optional dots are tolerated between letters since OCR frequently
 * reads "B.D." or "BD" interchangeably.
 */
const FREQUENCY_ABBR_PATTERN =
  /\b(o\.?d\.?|b\.?d\.?|t\.?d\.?s\.?|q\.?i\.?d\.?|s\.?o\.?s\.?|h\.?s\.?|a\.?c\.?|p\.?c\.?|stat\.?|prn\.?)\b/i;

const FREQUENCY_NUMERIC_PATTERN = /\b\d\s*-\s*\d\s*-\s*\d\b/;
const FREQUENCY_TEXT_PATTERN =
  /\b(once|twice|thrice|three times|four times|1|2|3)\s*(a|per)?\s*(day|daily)\b|\b(morning|evening|night|bedtime)\b|\bafter\s+food\b|\bbefore\s+food\b/i;
const STRENGTH_PATTERN = /\b\d+(\.\d+)?\s*(mg|ml|mcg|g|iu)\b/i;
const DURATION_PATTERN = /\b\d+\s*(day|days|week|weeks|month|months)\b/i;

/**
 * Quantity taken per dose ("1 tablet", "2 caps", "1 tsp"), distinct
 * from strength (the drug's potency, e.g. "500mg"). This is the
 * "dosage" signal referenced in confidence scoring below.
 */
const DOSAGE_QUANTITY_PATTERN =
  /\b\d+\s*(tabs?|tablets?|caps?|capsules?|tsp|tbsp|drops?)\b/i;

const LEADING_MARKER_PATTERN = /^\s*(\d+[.)]|[-•*])\s*/;

/**
 * A leftover field label with nothing after it once its value has been
 * matched out ("Duration:", "Dosage —", "Freq"), stripped so it doesn't
 * get mistaken for genuine instruction text. This only ever fires on
 * text that's already had the actual duration/dosage/frequency value
 * removed, so stripping the label can't lose real information.
 */
const INSTRUCTION_LABEL_PATTERN = /^\s*(duration|dosage|dose|frequency|freq|instructions?)\s*[:\-–]*\s*/i;

/** One candidate medicine line surfaced by the heuristic, before Anthropic ever sees it. */
export interface HeuristicCandidate {
  /** The OCR line exactly as it appeared, after only leading list-marker removal. */
  originalLine: string;
  /** The medicine-name guess: OCR text with dosage-form prefix and detected fields stripped out. Never spell-corrected. */
  medicineName: string;
  dosage?: string;
  strength?: string;
  duration?: string;
  frequency?: string;
  instructions?: string;
  /** 0..1 confidence this line names a real medicine, from signal count alone (no AI involved). */
  confidence: number;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Whole-word/whole-phrase containment check, used for every
 * IGNORE_WORDS/EXCLUDE_PHRASES lookup below. Plain `.includes()` on a
 * short word is a real false-positive trap in this domain: "dr" (an
 * IGNORE_WORDS entry) is a substring of "Benadryl", and "age" is a
 * substring of "dosage" — both would otherwise wrongly mark a
 * perfectly good medicine line as boilerplate. `\b...\b` requires an
 * actual word boundary on each side, so short entries only match
 * themselves as a standalone word, not as a fragment of a longer one.
 */
function containsWholeWord(normalized: string, phrase: string): boolean {
  const trimmed = phrase.trim();
  if (!trimmed) return false;
  return new RegExp(`\\b${escapeRegExp(trimmed)}\\b`).test(normalized);
}

function matchFrequency(rawLine: string): string | undefined {
  const numeric = rawLine.match(FREQUENCY_NUMERIC_PATTERN)?.[0];
  if (numeric) return numeric.trim();

  const abbr = rawLine.match(FREQUENCY_ABBR_PATTERN)?.[0];
  if (abbr) return abbr.trim();

  const text = rawLine.match(FREQUENCY_TEXT_PATTERN)?.[0];
  if (text) return text.trim();

  return undefined;
}

/** Strips a matched substring out of a line, same as the repeated `nameGuess.replace(...)` calls this file already did per-field. */
function strip(text: string, match: RegExpMatchArray | string | null | undefined): string {
  if (!match) return text;
  const value = typeof match === "string" ? match : match[0];
  return text.replace(value, "");
}

/**
 * Whatever's left of a continuation line once its dosage quantity,
 * strength, frequency, and duration have been matched out becomes
 * candidate free-text instructions ("30 minutes before breakfast",
 * "with a full glass of water") — genuinely useful guidance that isn't
 * any of the other structured fields. A bare field label with nothing
 * after it ("Duration:") is treated as noise, not instructions.
 */
function extractInstructionRemainder(line: string): string | undefined {
  let remainder = line;

  const strengthMatch = remainder.match(STRENGTH_PATTERN);
  remainder = strip(remainder, strengthMatch);

  const durationMatch = remainder.match(DURATION_PATTERN);
  remainder = strip(remainder, durationMatch);

  const dosageQuantityMatch = remainder.match(DOSAGE_QUANTITY_PATTERN);
  remainder = strip(remainder, dosageQuantityMatch);

  if (matchFrequency(remainder)) {
    remainder = remainder
      .replace(FREQUENCY_NUMERIC_PATTERN, "")
      .replace(FREQUENCY_ABBR_PATTERN, "")
      .replace(FREQUENCY_TEXT_PATTERN, "");
  }

  remainder = remainder
    .replace(INSTRUCTION_LABEL_PATTERN, "")
    .replace(/[:\-–]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  return remainder.length >= 3 ? remainder : undefined;
}

/**
 * Turns one accumulated medicine block — a header line starting with a
 * dosage form, plus zero or more continuation lines describing it —
 * into a single candidate. Returns null if, even after stripping every
 * detected field back out, there's no plausible medicine name left on
 * the header line (better to silently drop a block than report a
 * medicine with an empty or nonsense name).
 */
function finalizeBlock(headerLine: string, continuationLines: string[]): HeuristicCandidate | null {
  const allLines = [headerLine, ...continuationLines];

  // Name-guess construction only ever looks at the header line — the
  // line that actually starts with the dosage form and (typically)
  // states the medicine's name — never at continuation lines, so a
  // continuation line's own numbers/words can't leak into the name.
  const headerStrengthMatch = headerLine.match(STRENGTH_PATTERN);
  const headerDurationMatch = headerLine.match(DURATION_PATTERN);
  const headerDosageQuantityMatch = headerLine.match(DOSAGE_QUANTITY_PATTERN);
  const headerFrequency = matchFrequency(headerLine);

  let nameGuess = headerLine.replace(DOSAGE_FORM_PATTERN, "");
  nameGuess = strip(nameGuess, headerStrengthMatch);
  nameGuess = strip(nameGuess, headerDurationMatch);
  nameGuess = strip(nameGuess, headerDosageQuantityMatch);
  if (headerFrequency) {
    nameGuess = nameGuess
      .replace(FREQUENCY_NUMERIC_PATTERN, "")
      .replace(FREQUENCY_ABBR_PATTERN, "")
      .replace(FREQUENCY_TEXT_PATTERN, "");
  }
  nameGuess = nameGuess.replace(/\s+/g, " ").trim();

  if (nameGuess.length < 3) return null;

  // Structured fields, by contrast, are searched for across the WHOLE
  // block in order (header first, then each continuation line) and the
  // first match wins — this is the actual fix real prescriptions need:
  // "Tab Pantocid DSR / 1 capsule once daily / 30 minutes before
  // breakfast / Duration: 5 days" states dosage and frequency on line
  // 2 and duration on line 4, never on the header line itself.
  let strengthMatch: RegExpMatchArray | null = null;
  let durationMatch: RegExpMatchArray | null = null;
  let dosageQuantityMatch: RegExpMatchArray | null = null;
  let frequency: string | undefined;

  for (const line of allLines) {
    if (!strengthMatch) strengthMatch = line.match(STRENGTH_PATTERN);
    if (!durationMatch) durationMatch = line.match(DURATION_PATTERN);
    if (!dosageQuantityMatch) dosageQuantityMatch = line.match(DOSAGE_QUANTITY_PATTERN);
    if (!frequency) frequency = matchFrequency(line);
  }

  const instructionParts = continuationLines
    .map(extractInstructionRemainder)
    .filter((part): part is string => Boolean(part));
  const instructions = instructionParts.length ? instructionParts.join("; ") : undefined;

  // Confidence: five independent signals, each worth an equal 0.2,
  // rather than a flat constant. A block with a dosage-form prefix,
  // strength, dosage quantity, frequency, and duration all present
  // (anywhere in the block, not just the header line) scores 1.0; a
  // block that only barely qualified (just the dosage-form prefix,
  // nothing else found anywhere in its lines) scores 0.2.
  let confidence = 0.2; // the dosage-form prefix that started this block
  if (strengthMatch) confidence += 0.2;
  if (dosageQuantityMatch) confidence += 0.2;
  if (frequency) confidence += 0.2;
  if (durationMatch) confidence += 0.2;
  confidence = Math.min(1, Math.max(0, confidence));

  return {
    originalLine: headerLine,
    medicineName: nameGuess,
    dosage: dosageQuantityMatch?.[0]?.trim(),
    strength: strengthMatch?.[0]?.trim(),
    duration: durationMatch?.[0]?.trim(),
    frequency,
    instructions,
    confidence,
  };
}

/**
 * A dependency-free, BLOCK-based heuristic that decides — before
 * Anthropic ever runs — which OCR lines could possibly be medicines,
 * and groups each medicine's multi-line description into one
 * candidate. This is the sole gate on medicine *identity*: only blocks
 * built here are ever shown to Anthropic, and Anthropic never adds,
 * removes, or renames blocks afterward (see extractMedicinesWithAI.ts).
 *
 * Real printed prescriptions describe one medicine across several
 * lines — the name (with its dosage form), then dosage/frequency on
 * one line, timing instructions on another, duration on a third.
 * Parsing line-by-line (the previous approach) treats each of those as
 * an independent candidate, which both misses fields that live on a
 * different line than the name and risks turning one real medicine
 * into several spurious ones. Instead:
 *
 *   - A new medicine block STARTS when a line begins with a dosage
 *     form (Tab, Cap, Syp, Inj, Cream, Ointment, Drops, Inhaler,
 *     Rotacap, ...) — real prescriptions essentially never start a
 *     medicine's description any other way.
 *   - Every line after that belongs to the same block — and so the
 *     same medicine — until either another dosage-form line starts the
 *     next medicine, or a line matches the exclude/ignore lists (an
 *     Advice/Diagnosis/Investigation/Follow-up/signature section
 *     beginning), which closes the block without opening a new one.
 *
 * This does not "understand" OCR typos the way an LLM does — spelling
 * is left completely untouched; that's the medicine database's job.
 */
export function heuristicExtract(ocrText: string): HeuristicCandidate[] {
  const lines = ocrText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const results: HeuristicCandidate[] = [];

  let blockHeader: string | null = null;
  let blockLines: string[] = [];

  const closeBlock = () => {
    if (blockHeader === null) return;
    const candidate = finalizeBlock(blockHeader, blockLines);
    if (candidate) results.push(candidate);
    blockHeader = null;
    blockLines = [];
  };

  for (const original of lines) {
    const originalLine = original.replace(LEADING_MARKER_PATTERN, "");

    console.log("OCR LINE:", JSON.stringify(originalLine));
    console.log("Starts new medicine?", DOSAGE_FORM_PATTERN.test(originalLine));
    const normalized = normalizeOCRText(originalLine);

    // Negligible/garbage lines (empty after normalizing, or a bare
    // number) are silently ignored — they neither start nor end a
    // block, since a single stray OCR artifact shouldn't be able to
    // prematurely cut off a medicine's real continuation lines. A
    // short line is only treated as garbage if it isn't itself a
    // recognized frequency abbreviation — "BD", "OD", and "HS" are
    // exactly two characters and legitimately appear alone on their
    // own line, and would otherwise be wrongly discarded before ever
    // being checked for their frequency signal.
    if (!normalized) continue;
    if (/^\d+$/.test(normalized)) continue;
    if (normalized.length < 3 && !FREQUENCY_ABBR_PATTERN.test(originalLine)) continue;

    // An Advice/Diagnosis/Investigation/Follow-up/vitals/signature line
    // — checked before the dosage-form check, since this is the
    // stronger, more specific signal. This both keeps such lines from
    // ever being mistaken for a medicine AND closes out whatever
    // medicine block is currently open, exactly as a section boundary
    // should.
    if (
      IGNORE_WORDS.some((word) => containsWholeWord(normalized, word)) ||
      EXCLUDE_PHRASES.some((phrase) => containsWholeWord(normalized, phrase))
    ) {
      closeBlock();
      continue;
    }

    const startsNewMedicine = DOSAGE_FORM_PATTERN.test(originalLine);

    if (startsNewMedicine) {
      closeBlock();
      blockHeader = originalLine;
      blockLines = [];
      continue;
    }

    // A continuation line: belongs to whichever medicine block is
    // currently open. If no block is open (boilerplate before the
    // first medicine, or between a closed block and the next one),
    // there's nowhere for it to go, so it's discarded — matching the
    // original per-line heuristic's behavior of never inventing a
    // candidate from a line with no dosage-form prefix.
    if (blockHeader !== null) {
      blockLines.push(originalLine);
    }
  }

  closeBlock();

  return results;
}