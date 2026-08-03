import { NextRequest, NextResponse } from "next/server";
import { lookupIngredientLabels } from "@/lib/safety/openFdaLookup";
import { verifyRequest, UnauthorizedError } from "@/lib/auth/verifyRequest";

// Each ingredient triggers an outbound openFDA lookup — capped so a
// single request can't fan out into an unbounded number of external
// calls. Well above any real prescription's ingredient count.
const MAX_INGREDIENTS = 50;

export async function POST(request: NextRequest) {
  try {
    await verifyRequest(request);
  } catch (err) {
    if (err instanceof UnauthorizedError) return NextResponse.json({ error: err.message }, { status: 401 });
    throw err;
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

  const ingredients = (body as { ingredients?: unknown })?.ingredients;

  if (!Array.isArray(ingredients) || !ingredients.every((i) => typeof i === "string")) {
    return NextResponse.json(
      { error: "ingredients must be an array of strings." },
      { status: 400 }
    );
  }

  if (ingredients.length > MAX_INGREDIENTS) {
    return NextResponse.json({ error: "Too many ingredients in a single request." }, { status: 413 });
  }

  if (!ingredients.length) {
    return NextResponse.json({ results: [] });
  }

  try {
    const results = await lookupIngredientLabels(ingredients);
    return NextResponse.json({ results });
  } catch (err) {
    console.error("[medora] /api/safety/analyze failed:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Could not look up safety information right now." }, { status: 500 });
  }
}
