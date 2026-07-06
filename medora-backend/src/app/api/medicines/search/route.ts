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
 * bad." Chosen conservatively: genuine (if messy) medicine reads
 * consistently score well above this; unrelated text consistently
 * scores below it.
 */
const MIN_MATCH_CONFIDENCE = 35;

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

  return NextResponse.json({ results });
}
