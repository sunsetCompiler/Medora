"use client";

import { CheckCircle2 } from "lucide-react";
import { useMedication } from "@/context/MedicationContext";

export default function ProgressCard() {
  const { medications } = useMedication();

  const total = medications.length;
  const completed = medications.filter(
    (m) => m.completed
  ).length;
  const percentage =
    total === 0 ? 0 : (completed / total) * 100;

  return (
    <div className="rounded-[30px] bg-white p-6 shadow-[0_20px_60px_rgba(0,0,0,0.06)]">

      <div className="flex items-center justify-between">

        <div>

          <p className="text-sm uppercase tracking-[0.3em] text-neutral-500">
            TODAY'S PROGRESS
          </p>

          <h2 className="mt-2 text-3xl font-semibold">
            {completed} / {total}
          </h2>

        </div>

        <div className="flex h-14 w-14 items-center justify-center rounded-full bg-green-100">
          <CheckCircle2
            className="text-green-600"
            size={28}
          />
        </div>

      </div>

      <div className="mt-6 h-3 overflow-hidden rounded-full bg-neutral-200">

        <div
          className="h-full rounded-full bg-green-500 transition-all duration-700"
          style={{
            width: `${percentage}%`,
          }}
        />

      </div>

      <p className="mt-4 text-neutral-500">

        {completed === total
          ? "Fantastic! You've completed all medications for today."
          : `${total - completed} medication${
              total - completed === 1 ? "" : "s"
            } remaining today.`}

      </p>

    </div>
  );
}