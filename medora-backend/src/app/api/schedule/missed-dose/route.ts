import { NextRequest, NextResponse } from "next/server";
import { getMissedDoseStatus } from "@/lib/scheduling/missedDose";
import type { MedicationSchedule } from "@/lib/scheduling/types";
import { verifyRequest, UnauthorizedError } from "@/lib/auth/verifyRequest";

function isMedicationSchedule(value: unknown): value is MedicationSchedule {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.medicationId === "string" &&
    typeof v.medicineName === "string" &&
    Array.isArray(v.slots) &&
    typeof v.source === "string" &&
    typeof v.explanation === "string" &&
    typeof v.flexible === "boolean"
  );
}

/**
 * POST /api/schedule/missed-dose
 * body: { schedule: MedicationSchedule, completed: boolean, now?: string (ISO) }
 * -> MissedDoseStatus | null
 *
 * Wraps the existing pure getMissedDoseStatus() function — same
 * conservative, non-invented guidance as the web app.
 */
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

  const schedule = (body as { schedule?: unknown })?.schedule;
  const completed = (body as { completed?: unknown })?.completed;
  const nowRaw = (body as { now?: unknown })?.now;

  if (!isMedicationSchedule(schedule) || typeof completed !== "boolean") {
    return NextResponse.json(
      {
        error:
          "schedule (MedicationSchedule) and completed (boolean) are required.",
      },
      { status: 400 }
    );
  }

  const now = typeof nowRaw === "string" ? new Date(nowRaw) : new Date();
  if (Number.isNaN(now.getTime())) {
    return NextResponse.json(
      { error: "now must be a valid ISO date string if provided." },
      { status: 400 }
    );
  }

  const status = getMissedDoseStatus(schedule, completed, now);

  return NextResponse.json({ status });
}
