import { NextRequest, NextResponse } from "next/server";
import { extractMedicinesWithAI } from "@/lib/ai/extractMedicinesWithAI";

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

  const ocrText = (body as { ocrText?: unknown })?.ocrText;

  if (typeof ocrText !== "string" || !ocrText.trim()) {
    return NextResponse.json(
      { error: "ocrText is required and must be a non-empty string." },
      { status: 400 }
    );
  }

  const { lines, usedAI, meta } = await extractMedicinesWithAI(ocrText);

  return NextResponse.json({ lines, usedAI, meta });
}
