import "server-only";

import type { ExtractedMedicineLine, ExtractedPrescriptionMeta } from "@/lib/ai/types";

/**
 * Handwritten prescriptions are read by an AI Vision model (see
 * src/lib/ai/visionExtraction.ts) instead of Tesseract, which produces
 * already-structured medicines directly — there's no "OCR text" for it
 * to return in the way Tesseract does. But the mobile app's contract
 * with this backend is fixed: POST /api/ocr/extract returns
 * `{ text: string }`, and that same string is what gets sent on to
 * POST /api/extract-medicines as `ocrText`. Rather than change either
 * route's request/response shape (which the brief explicitly forbids,
 * and which would require a mobile app update), the Vision result is
 * serialized into that same `text` string behind a marker no real OCR
 * output could ever produce, and extractMedicinesWithAI() unwraps it
 * transparently before doing anything else. From the frontend's
 * perspective, both routes behave exactly as documented; it never knows
 * or needs to know that a photo was handwritten.
 */

const ENVELOPE_MARKER = "\u0000MEDORA_VISION_RESULT_V1\u0000";

export interface VisionEnvelopePayload {
  meta: ExtractedPrescriptionMeta;
  lines: ExtractedMedicineLine[];
}

export function encodeVisionEnvelope(payload: VisionEnvelopePayload): string {
  return ENVELOPE_MARKER + JSON.stringify(payload);
}

/** Returns the decoded payload if `text` is a Vision envelope, otherwise null (meaning: treat it as normal OCR text). */
export function decodeVisionEnvelope(text: string): VisionEnvelopePayload | null {
  if (!text.startsWith(ENVELOPE_MARKER)) return null;

  try {
    const parsed = JSON.parse(text.slice(ENVELOPE_MARKER.length));
    if (!parsed || typeof parsed !== "object") return null;
    if (!Array.isArray(parsed.lines)) return null;
    return {
      meta: (parsed.meta ?? {}) as ExtractedPrescriptionMeta,
      lines: parsed.lines as ExtractedMedicineLine[],
    };
  } catch {
    return null;
  }
}
