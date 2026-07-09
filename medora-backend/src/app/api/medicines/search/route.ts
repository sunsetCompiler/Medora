import { NextRequest, NextResponse } from "next/server";
import {
  findBestMatch,
  searchMedicines,
  type ExtractionHint,
} from "@/lib/drugDatabase/lookup";
import type { ExtractedMedicineLine } from "@/lib/ai/types";

export interface MatchResult {
  query: ExtractedMedicineLine;
  medicine: ReturnType<typeof findBestMatch>[number]["medicine"] | null;
  confidence: number;
  reason: string;
}

/**
 * Below this, we don't have enough evidence this is a real match — a
 * completely unrelated fragment of text can still score something
 * through neutral defaults and fuzzy fallback, so a floor is needed
 * rather than always returning "the best of what we found, however
 * bad." 60 aligns with the confidence tiers in scoreCandidates: 99
 * (exact), 95 (excellent fuzzy), and 85 (minor OCR typo) all clear this
 * bar comfortably; only the weak/borderline 65-tier and rejected
 * 0-confidence matches fall under it and are never auto-accepted.
 */
const MIN_MATCH_CONFIDENCE = 60;

/** Simple raw-query lookup, e.g. GET /api/medicines/search?q=crocin */
export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams.get("q") ?? "";
  const results = searchMedicines(q, 10);
  return NextResponse.json({ results });
}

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

  const items = (body as { items?: unknown })?.items;

  if (!Array.isArray(items)) {
    return NextResponse.json(
      { error: "items must be an array of extracted medicine lines." },
      { status: 400 }
    );
  }

  // TEMPORARY debug logging for the handwritten-prescription fallback
  // investigation — remove once the pipeline is confirmed reliable.
  console.info("[matcher-debug] input items:", items);

  const results: MatchResult[] = items.map((item: ExtractedMedicineLine) => {
    const hint: ExtractionHint = {
      name: item.name,
      strength: item.strength,
      aiConfidence: item.confidence,
    };

    const ranked = findBestMatch(hint, 8);

    if (!ranked.length) {
      return {
        query: item,
        medicine: null,
        confidence: 0,
        reason: "No matching medicine found in the database.",
      };
    }

    const best = ranked[0];

    if (best.confidence < MIN_MATCH_CONFIDENCE) {
      // Below the acceptance floor — never hand back an unvalidated
      // guess as if it were a real match. The caller (upload/review.tsx
      // in the mobile app) treats `medicine: null` as "let the person
      // pick or enter this one manually," which is the safe behavior
      // for a low-confidence match, not silently substituting a
      // possibly-wrong medicine with a "please verify" caveat attached.
      return {
        query: item,
        medicine: null,
        confidence: best.confidence,
        reason: "No confident match found in the database for this text.",
      };
    }

    return {
      query: item,
      medicine: best.medicine,
      confidence: best.confidence,
      reason: best.reason,
    };
  });

  console.info("[matcher-debug] output results:", results);

  return NextResponse.json({ results });
}
