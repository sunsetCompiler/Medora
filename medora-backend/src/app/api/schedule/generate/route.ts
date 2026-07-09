import { NextRequest, NextResponse } from "next/server";
import {
  generateSchedule,
  type SchedulableMedication,
} from "@/lib/scheduling/generateSchedule";
import { buildSafetySummary } from "@/lib/scheduling/safetySummary";

function isSchedulableMedication(value: unknown): value is SchedulableMedication {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.id === "string" &&
    typeof v.name === "string" &&
    Array.isArray(v.generic) &&
    v.generic.every((g) => typeof g === "string") &&
    typeof v.frequency === "string" &&
    (v.instructions === undefined || typeof v.instructions === "string")
  );
}

/**
 * POST /api/schedule/generate
 * body: { medicines: SchedulableMedication[] }
 * -> { schedule, interactions, safetySummary }
 *
 * Wraps the existing pure generateSchedule()/buildSafetySummary()
 * functions (src/lib/scheduling) — no logic duplicated, this is just
 * the HTTP entry point clients (including the mobile app) call
 * instead of re-implementing scheduling themselves.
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

  const medicines = (body as { medicines?: unknown })?.medicines;

  if (!Array.isArray(medicines) || !medicines.every(isSchedulableMedication)) {
    return NextResponse.json(
      {
        error:
          "medicines must be an array of { id, name, generic, frequency, instructions? }.",
      },
      { status: 400 }
    );
  }

  const { schedule, interactions } = generateSchedule(medicines);
  const safetySummary = buildSafetySummary(medicines.length, interactions);

  return NextResponse.json({ schedule, interactions, safetySummary });
}
