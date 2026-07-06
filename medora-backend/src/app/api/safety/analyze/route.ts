import { NextRequest, NextResponse } from "next/server";
import { lookupIngredientLabels } from "@/lib/safety/openFdaLookup";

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

  const ingredients = (body as { ingredients?: unknown })?.ingredients;

  if (!Array.isArray(ingredients) || !ingredients.every((i) => typeof i === "string")) {
    return NextResponse.json(
      { error: "ingredients must be an array of strings." },
      { status: 400 }
    );
  }

  if (!ingredients.length) {
    return NextResponse.json({ results: [] });
  }

  const results = await lookupIngredientLabels(ingredients);

  return NextResponse.json({ results });
}
