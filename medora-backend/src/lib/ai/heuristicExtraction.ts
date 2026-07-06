import { normalizeOCRText } from "@/lib/ocr/normalizeOCRText";
import type { ExtractedMedicineLine } from "./types";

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

const FREQUENCY_NUMERIC_PATTERN = /\b\d\s*-\s*\d\s*-\s*\d\b/;
const FREQUENCY_TEXT_PATTERN =
  /\b(once|twice|thrice|three times|four times|1|2|3)\s*(a|per)?\s*(day|daily)\b|\b(morning|evening|night|bedtime)\b|\bafter\s+food\b|\bbefore\s+food\b/i;
const STRENGTH_PATTERN = /\b\d+(\.\d+)?\s*(mg|ml|mcg|g|iu)\b/i;
const DURATION_PATTERN = /\b\d+\s*(day|days|week|weeks|month|months)\b/i;
const LEADING_MARKER_PATTERN = /^\s*(\d+[.)]|[-•*])\s*/;

/**
 * A dependency-free, line-based heuristic used only when no AI API key
 * is configured. It's intentionally conservative: real prescription
 * medicine lines almost always state a strength ("500mg") or a dosing
 * frequency ("1-0-1", "twice daily") — advice, vitals, and follow-up
 * notes almost never do. Requiring one of those as a gate, on top of
 * an explicit exclude-list, is what keeps a 5-medicine prescription
 * from producing 15 candidates. This does not "understand" OCR typos
 * the way an LLM does — configure ANTHROPIC_API_KEY for that (see
 * extractMedicinesWithAI.ts).
 */
export function heuristicExtract(ocrText: string): ExtractedMedicineLine[] {
  const lines = ocrText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const results: ExtractedMedicineLine[] = [];

  for (const original of lines) {
    const rawLine = original.replace(LEADING_MARKER_PATTERN, "");
    const normalized = normalizeOCRText(rawLine);

    if (!normalized || normalized.length < 3) continue;
    if (IGNORE_WORDS.some((word) => normalized.includes(word))) continue;
    if (EXCLUDE_PHRASES.some((phrase) => normalized.includes(phrase))) continue;
    if (/^\d+$/.test(normalized)) continue;

    const strengthMatch = rawLine.match(STRENGTH_PATTERN);
    const durationMatch = rawLine.match(DURATION_PATTERN);
    const numericFrequencyMatch = rawLine.match(FREQUENCY_NUMERIC_PATTERN);
    const textFrequencyMatch = rawLine.match(FREQUENCY_TEXT_PATTERN);
    const frequencyMatch = numericFrequencyMatch ?? textFrequencyMatch;

    // The core precision gate: without a strength or a frequency
    // pattern, there's no reliable signal this line names a medicine
    // at all (vs. advice, a heading, or free text) — skip it rather
    // than guess.
    if (!strengthMatch && !frequencyMatch) continue;

    // Strip strength/frequency/duration tokens back out of the name guess.
    let nameGuess = rawLine;
    if (strengthMatch) nameGuess = nameGuess.replace(strengthMatch[0], "");
    if (durationMatch) nameGuess = nameGuess.replace(durationMatch[0], "");
    if (frequencyMatch) nameGuess = nameGuess.replace(frequencyMatch[0], "");
    nameGuess = nameGuess.replace(/\s+/g, " ").trim();

    if (nameGuess.length < 3) continue;

    results.push({
      name: nameGuess,
      strength: strengthMatch?.[0]?.trim(),
      frequency: frequencyMatch?.[0]?.trim(),
      duration: durationMatch?.[0]?.trim(),
      instructions: undefined,
      confidence: 0.5,
    });
  }

  return results;
}
