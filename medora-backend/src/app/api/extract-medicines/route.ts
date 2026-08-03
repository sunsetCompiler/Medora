import { NextRequest, NextResponse } from "next/server";
import { extractMedicinesWithAI } from "@/lib/ai/extractMedicinesWithAI";
import { verifyRequest, UnauthorizedError } from "@/lib/auth/verifyRequest";
import { checkRateLimit } from "@/lib/rateLimit";

// This can invoke a real, metered AI call (see extractMedicinesWithAI) —
// must be a signed-in Medora account, not open to anyone.
const MAX_OCR_TEXT_LENGTH = 20000;
const RATE_LIMIT_MAX = 15;
const RATE_LIMIT_WINDOW_MS = 5 * 60 * 1000;

export async function POST(request: NextRequest) {
  let uid: string;
  try {
    ({ uid } = await verifyRequest(request));
  } catch (err) {
    if (err instanceof UnauthorizedError) return NextResponse.json({ error: err.message }, { status: 401 });
    throw err;
  }

  const rateLimit = await checkRateLimit(uid, "extract-medicines", RATE_LIMIT_MAX, RATE_LIMIT_WINDOW_MS);
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: "Too many requests in a short time. Please wait a moment and try again." },
      { status: 429, headers: { "Retry-After": String(rateLimit.retryAfterSeconds) } }
    );
  }

  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Request body must be JSON." },
      { status: 400 }
    );
  }

  const ocrText = (body as { ocrText?: unknown })?.ocrText;

  if (typeof ocrText !== "string" || !ocrText.trim()) {
    return NextResponse.json(
      { error: "ocrText is required and must be a non-empty string." },
      { status: 400 }
    );
  }

  if (ocrText.length > MAX_OCR_TEXT_LENGTH) {
    return NextResponse.json({ error: "This text is too long to process." }, { status: 413 });
  }

  try {
    const { lines, usedAI, meta } = await extractMedicinesWithAI(ocrText);
    return NextResponse.json({ lines, usedAI, meta });
  } catch (err) {
    console.error("[medora] /api/extract-medicines failed:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Could not extract medicines from this text." }, { status: 500 });
  }
}
