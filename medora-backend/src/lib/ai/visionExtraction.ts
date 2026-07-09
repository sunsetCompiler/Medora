import "server-only";

import Anthropic from "@anthropic-ai/sdk";
import type { ExtractedMedicineLine, ExtractedPrescriptionMeta } from "./types";

/**
 * Fallback path for prescriptions Tesseract cannot read — almost
 * always handwritten ones, though the same fallback also helps with
 * heavily stylized printed text or very poor photo quality. This is
 * the ONE deliberate exception to the "Anthropic never supplies a
 * medicine name" rule that governs the rest of this codebase's OCR
 * pipeline (see extractMedicinesWithAI.ts): that rule works by having
 * a text-based heuristic (heuristicExtract) decide medicine identity
 * from OCR text, with Anthropic only filling in structured fields
 * around it. That's structurally impossible here — there is no usable
 * OCR text to run a text heuristic against; illegible handwriting is
 * exactly why this function is being called at all. The AI Vision
 * model reads the original photo directly, so it is necessarily the
 * source of medicine identity for this path.
 *
 * This does not leave the app without a safety net, though — it moves
 * to a different, still-real one:
 *   1. This path only ever runs when evaluateOcrQuality() has already
 *      determined Tesseract's output is unreliable (see
 *      src/lib/ocr/evaluateOcrQuality.ts) — it is never used on a
 *      clear printed prescription, where the stronger, structural
 *      guarantee above still fully applies.
 *   2. Every name this function returns still has to survive the
 *      existing medicine-database fuzzy match
 *      (src/app/api/medicines/search/route.ts) before it's shown as a
 *      confident match — anything under the same 60-confidence floor
 *      used everywhere else is rejected there exactly as it would be
 *      for a printed prescription.
 *   3. The person reviewing the scan (upload/review.tsx in the mobile
 *      app) sees and confirms every medicine before it's saved,
 *      regardless of which path produced it.
 */

const VISION_SYSTEM_PROMPT = `You are reading a photo of a handwritten (or otherwise hard-to-scan) medical prescription.

Do your best to read every medicine, even if the handwriting is messy. This is a fallback used specifically because automated text recognition already failed — a partial, lower-confidence reading is far more useful to the person than an empty result. Only leave the medicines list empty if the image genuinely shows no medicine section at all (e.g. it's blank, or entirely unrelated to a prescription).

For each medicine you can make out AT ALL — even from just a plausible partial name plus a dosage, frequency, or duration next to it — include it, with your honest confidence:
- confidence 0.7-1.0: you're confident you read the name correctly
- confidence 0.4-0.69: you have a reasonable, plausible reading but real handwriting ambiguity remains
- confidence below 0.4: it's mostly a guess from context (e.g. dosage pattern suggests a medicine name is present) but you're quite unsure of the exact name

Never invent a medicine that has no corresponding handwriting at all — but do not withhold a plausible reading just because you're not fully certain. Lower confidence, not omission, is how you express uncertainty here.

Extract:
- doctorName
- clinicName
- diagnosis
- medicines: an array, each with:
  - name (your best reading — never omit this if you can identify ANY plausible medicine name text, even partially)
  - dosage (quantity per dose, e.g. "1 tablet")
  - strength (e.g. "500mg")
  - frequency (e.g. "twice daily", "1-0-1", "BD")
  - duration (e.g. "5 days")
  - instructions (e.g. "after food")
  - confidence: a number from 0 to 1, per the scale above

Return JSON only, in exactly this shape, with no markdown formatting and no prose before or after it:
{"doctorName": "...", "clinicName": "...", "diagnosis": "...", "medicines": [{"name": "...", "dosage": "...", "strength": "...", "frequency": "...", "duration": "...", "instructions": "...", "confidence": 0.7}]}

Omit a top-level field only if it's genuinely not present. Omit an individual medicine field only if there's truly nothing there for it. Only return an empty medicines array if there is no medicine section visible in the image at all.`;

/** TEMPORARY debug logging for the handwritten-prescription fallback investigation — logs unconditionally, remove once the pipeline is confirmed reliable in production. */
function logDebug(label: string, data: unknown) {
  console.info(`[vision-debug] ${label}:`, data);
}

function stripCodeFences(text: string): string {
  const trimmed = text.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/);
  return fenced ? fenced[1] : trimmed;
}

function cleanString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}

/** Accepts either the intended 0..1 scale or a model mistakenly using 0..100, and always returns a safe 0..1 number. */
function normalizeConfidence(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0.5;
  const normalized = value > 1 ? value / 100 : value;
  return Math.min(1, Math.max(0, normalized));
}

function toExtractedMedicineLine(raw: unknown): ExtractedMedicineLine | null {
  if (typeof raw !== "object" || raw === null) return null;
  const item = raw as Record<string, unknown>;

  const name = cleanString(item.name);
  if (!name) return null; // a medicine with no readable name isn't usable downstream

  return {
    name,
    dosage: cleanString(item.dosage),
    strength: cleanString(item.strength),
    frequency: cleanString(item.frequency),
    duration: cleanString(item.duration),
    instructions: cleanString(item.instructions),
    confidence: normalizeConfidence(item.confidence),
  };
}

export interface VisionExtractionResult {
  meta: ExtractedPrescriptionMeta;
  lines: ExtractedMedicineLine[];
}

export type VisionMediaType = "image/jpeg" | "image/png" | "image/gif" | "image/webp";

/**
 * Reads the ORIGINAL uploaded photo (not Tesseract's preprocessed,
 * grayscaled copy — that preprocessing is tuned for Tesseract, and
 * Vision benefits from the color/contrast information it discards)
 * and returns already-structured medicines. Returns null if Vision
 * itself fails or returns something unparseable, so the caller can
 * fall back to the existing OCR error response rather than surface an
 * internal AI error to the frontend.
 */
export async function extractWithVision(
  imageBase64: string,
  mediaType: VisionMediaType
): Promise<VisionExtractionResult | null> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    logDebug("skipped", "ANTHROPIC_API_KEY is not configured — cannot use Vision fallback");
    return null;
  }

  try {
    const client = new Anthropic({ apiKey });
    const model = process.env.ANTHROPIC_VISION_MODEL || process.env.ANTHROPIC_MODEL || "claude-sonnet-5";

    const response = await client.messages.create({
      model,
      max_tokens: 2000,
      system: VISION_SYSTEM_PROMPT,
      messages: [
        {
          role: "user",
          content: [
            {
              type: "image",
              source: { type: "base64", media_type: mediaType, data: imageBase64 },
            },
            {
              type: "text",
              text: "Read this prescription photo and return the JSON described in your instructions.",
            },
          ],
        },
      ],
    });

    const textBlock = response.content.find(
      (block): block is Anthropic.TextBlock => block.type === "text"
    );
    if (!textBlock) {
      logDebug("failure", "Vision response contained no text block at all");
      return null;
    }

    logDebug("raw response", textBlock.text);

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(stripCodeFences(textBlock.text)) as Record<string, unknown>;
    } catch (parseErr) {
      logDebug("failure", `Vision response was not valid JSON: ${(parseErr as Error).message}`);
      return null;
    }

    const meta: ExtractedPrescriptionMeta = {
      doctorName: cleanString(parsed.doctorName),
      clinicName: cleanString(parsed.clinicName),
      diagnosis: cleanString(parsed.diagnosis),
    };

    const rawMedicines = Array.isArray(parsed.medicines) ? parsed.medicines : [];
    if (!Array.isArray(parsed.medicines)) {
      logDebug(
        "warning",
        `Vision JSON had no "medicines" array (got ${typeof parsed.medicines}) — treating as zero medicines`
      );
    }

    const lines = rawMedicines
      .map(toExtractedMedicineLine)
      .filter((line): line is ExtractedMedicineLine => line !== null);

    if (rawMedicines.length > 0 && lines.length < rawMedicines.length) {
      logDebug(
        "warning",
        `Vision returned ${rawMedicines.length} medicine item(s) but only ${lines.length} had a usable name — the rest were dropped`
      );
    }

    logDebug("meta", meta);
    logDebug("extracted lines", lines);

    return { meta, lines };
  } catch (err) {
    logDebug("failure", `Vision call threw: ${err instanceof Error ? err.message : String(err)}`);
    return null;
  }
}
