import { NextRequest, NextResponse } from "next/server";
import { preprocessForOCR } from "@/lib/ocr/serverPreprocess";
import { recognizeText } from "@/lib/ocr/workerPool";
import { evaluateOcrQuality } from "@/lib/ocr/evaluateOcrQuality";
import { encodeVisionEnvelope } from "@/lib/ocr/visionEnvelope";
import { heuristicExtract } from "@/lib/ai/heuristicExtraction";
import { extractWithVision, type VisionMediaType } from "@/lib/ai/visionExtraction";

// Tesseract.js needs Node APIs (worker_threads, fs) — must not run on the edge runtime.
export const runtime = "nodejs";
// OCR (and, occasionally, the Vision fallback) can take a couple of seconds; extend the allowed duration where the host supports it.
export const maxDuration = 30;

const SUPPORTED_MEDIA_TYPES: readonly VisionMediaType[] = [
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
];

/**
 * Decodes a base64 (optionally data-URL-prefixed) image, returning both
 * the raw bytes and the declared media type if the client sent one —
 * the Vision fallback needs the correct media type; Tesseract doesn't
 * care, so this was previously discarded.
 */
function decodeBase64Image(input: string): { buffer: Buffer; mediaType: VisionMediaType } {
  const commaIndex = input.indexOf(",");
  const isDataUrl = input.startsWith("data:") && commaIndex !== -1;
  const base64 = isDataUrl ? input.slice(commaIndex + 1) : input;

  let mediaType: VisionMediaType = "image/jpeg";
  if (isDataUrl) {
    const match = input.slice(5, commaIndex).match(/^([^;]+)/);
    const declared = match?.[1];
    if (declared && (SUPPORTED_MEDIA_TYPES as readonly string[]).includes(declared)) {
      mediaType = declared as VisionMediaType;
    }
  }

  return { buffer: Buffer.from(base64, "base64"), mediaType };
}

/**
 * Opt-in, structured stage-timing log — off by default, enabled with
 * OCR_DEBUG_TIMING=true. This is what "profile every stage" in
 * production looks like without leaving permanent console noise in the
 * hot path: nothing is logged unless explicitly asked for.
 */
function logTiming(stages: Record<string, number>) {
  if (process.env.OCR_DEBUG_TIMING !== "true") return;
  const total = Object.values(stages).reduce((a, b) => a + b, 0);
  console.info("[ocr-timing]", { ...stages, totalMs: Math.round(total) });
}

/**
 * POST /api/ocr/extract
 * body: { imageBase64: string }  (data URL or raw base64)
 * -> { text: string }
 *
 * This is the mobile app's OCR entry point — the web app's OCR
 * (src/lib/ocr.ts) runs client-side in the browser via canvas + WASM,
 * which has no Node.js equivalent, so this route is a genuinely new
 * server-side implementation rather than a duplicate of existing code.
 *
 * PRINTED PRESCRIPTIONS (the common case): preprocessForOCR() downsizes
 * the image before Tesseract ever sees it, and recognizeText() draws
 * from a persistent worker pool (lib/ocr/workerPool.ts) instead of
 * creating and destroying a Tesseract worker per request. Nothing about
 * this path changes here — it's exactly as fast and exactly as before.
 *
 * HANDWRITTEN PRESCRIPTIONS (the fallback): Tesseract is not good at
 * handwriting, and no amount of image preprocessing reliably fixes
 * that. Rather than fail outright, evaluateOcrQuality() checks
 * Tesseract's own output for the signs of having failed (see that
 * module for exactly what it looks for and why several signals are
 * used instead of one). Only when it looks bad do we spend the extra
 * latency and cost of asking an AI Vision model to read the original
 * photo directly (extractWithVision()) — a clear printed prescription
 * never reaches this branch. The Vision model's structured result is
 * serialized into this route's normal `{ text }` response via
 * lib/ocr/visionEnvelope.ts, so the response SHAPE this route returns
 * never changes; extractMedicinesWithAI() transparently unwraps it on
 * the other end. The frontend never knows which path was used.
 */
export async function POST(request: NextRequest) {
  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Request body must be JSON." },
      { status: 400 }
    );
  }

  const imageBase64 = (body as { imageBase64?: unknown })?.imageBase64;

  if (typeof imageBase64 !== "string" || !imageBase64.trim()) {
    return NextResponse.json(
      { error: "imageBase64 is required and must be a non-empty string." },
      { status: 400 }
    );
  }

  let buffer: Buffer;
  let mediaType: VisionMediaType;
  const decodeStart = performance.now();

  try {
    const decoded = decodeBase64Image(imageBase64);
    buffer = decoded.buffer;
    mediaType = decoded.mediaType;
    if (!buffer.length) throw new Error("empty");
  } catch {
    return NextResponse.json(
      { error: "imageBase64 could not be decoded." },
      { status: 400 }
    );
  }

  const decodeMs = performance.now() - decodeStart;

  try {
    const preprocessStart = performance.now();
    const { buffer: processed } = await preprocessForOCR(buffer);
    const preprocessMs = performance.now() - preprocessStart;

    const recognizeStart = performance.now();
    const text = await recognizeText(processed);
    const recognizeMs = performance.now() - recognizeStart;

    const quality = evaluateOcrQuality(text, heuristicExtract(text).length);

    // TEMPORARY debug logging for the handwritten-prescription fallback
    // investigation — remove once the pipeline is confirmed reliable.
    console.info("[ocr-debug] raw OCR text:", text);
    console.info("[ocr-debug] quality result:", quality);

    if (quality.isGoodQuality) {
      console.info("OCR Mode: Printed");
      logTiming({ decodeMs, preprocessMs, recognizeMs });
      return NextResponse.json({ text });
    }

    // Tesseract's output looks unreliable — fall back to Vision on the
    // ORIGINAL (un-preprocessed) photo, per the module doc above.
    console.info("OCR Mode: Handwritten Vision", { badSignalCount: quality.badSignalCount });

    const visionStart = performance.now();
    const visionResult = await extractWithVision(buffer.toString("base64"), mediaType);
    const visionMs = performance.now() - visionStart;
    logTiming({ decodeMs, preprocessMs, recognizeMs, visionMs });

    console.info("[ocr-debug] vision fallback result:", visionResult);

    if (visionResult) {
      return NextResponse.json({ text: encodeVisionEnvelope(visionResult) });
    }

    // Vision also failed (no API key configured, the call errored, or
    // its response was unparseable — see [vision-debug] logs in
    // lib/ai/visionExtraction.ts for exactly which). Rather than
    // silently hand back Tesseract's already-known-unreliable text,
    // fall through to the same error response used when both systems
    // fail — never expose the underlying AI error to the frontend.
    console.info("[ocr-debug] both OCR and Vision failed — returning error response");
    return NextResponse.json(
      { error: "OCR failed to process this image. Try a clearer photo." },
      { status: 422 }
    );
  } catch (err) {
    console.info(
      "[ocr-debug] unhandled exception in OCR pipeline:",
      err instanceof Error ? err.message : err
    );
    return NextResponse.json(
      { error: "OCR failed to process this image. Try a clearer photo." },
      { status: 422 }
    );
  }
}
