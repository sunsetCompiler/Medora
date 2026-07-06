"use client";

import { useMemo, useState } from "react";
import {
  Clock,
  ChevronDown,
  AlertTriangle,
  AlertCircle,
  ShieldCheck,
  Info,
} from "lucide-react";

import { useMedication } from "@/context/MedicationContext";
import { generateSchedule } from "@/lib/scheduling/generateSchedule";
import { buildSafetySummary } from "@/lib/scheduling/safetySummary";
import { getMissedDoseStatus } from "@/lib/scheduling/missedDose";
import type { InteractionFinding } from "@/lib/scheduling/types";

function findingsFor(
  medicineName: string,
  interactions: InteractionFinding[]
): InteractionFinding[] {
  return interactions.filter((i) => i.medicineNames.includes(medicineName));
}

const CLASSIFICATION_STYLE: Record<string, string> = {
  "timing-resolvable": "bg-green-50 text-green-700",
  "monitoring-required": "bg-amber-50 text-amber-800",
  unresolved: "bg-red-50 text-red-700",
};

const CLASSIFICATION_LABEL: Record<string, string> = {
  "timing-resolvable": "Automatically adjusted",
  "monitoring-required": "Needs your attention",
  unresolved: "Review manually",
};

export default function MedicationTimeline() {
  const { medications } = useMedication();
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const { schedule, interactions } = useMemo(
    () =>
      generateSchedule(
        medications.map((m) => ({
          id: m.id,
          name: m.name,
          generic: m.generic,
          frequency: m.frequency,
          instructions: m.instructions,
        }))
      ),
    [medications]
  );

  const summary = useMemo(
    () => buildSafetySummary(medications.length, interactions),
    [medications.length, interactions]
  );

  if (medications.length === 0) return null;

  return (
    <div className="rounded-[28px] bg-white p-7 shadow">
      <div className="flex items-center gap-2">
        <Clock size={20} className="text-neutral-700" />
        <h2 className="text-xl font-semibold">Medication timeline</h2>
      </div>

      {summary && <p className="mt-3 text-sm text-neutral-500">{summary}</p>}

      <div className="mt-6 space-y-3">
        {schedule.map((entry) => {
          const medication = medications.find((m) => m.id === entry.medicationId);
          if (!medication) return null;

          const isExpanded = expandedId === entry.medicationId;
          const findings = findingsFor(entry.medicineName, interactions);
          const missedDose = getMissedDoseStatus(entry, medication.completed);

          return (
            <div
              key={entry.medicationId}
              className="rounded-2xl border border-neutral-200"
            >
              <button
                onClick={() =>
                  setExpandedId(isExpanded ? null : entry.medicationId)
                }
                className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left"
              >
                <div className="min-w-0">
                  <p className="font-medium text-neutral-900">
                    {entry.medicineName}
                  </p>
                  <p className="mt-0.5 text-sm text-neutral-500">
                    {entry.flexible
                      ? "As needed"
                      : entry.slots.map((s) => `${s.label} ${s.time}`).join(" · ")}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {missedDose && (
                    <span className="rounded-full bg-red-50 px-3 py-1 text-xs font-medium text-red-700">
                      Missed dose
                    </span>
                  )}
                  {findings.length > 0 && (
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-medium ${
                        CLASSIFICATION_STYLE[findings[0].classification]
                      }`}
                    >
                      {CLASSIFICATION_LABEL[findings[0].classification]}
                    </span>
                  )}
                  <ChevronDown
                    size={18}
                    className={`text-neutral-400 transition-transform ${
                      isExpanded ? "rotate-180" : ""
                    }`}
                  />
                </div>
              </button>

              {isExpanded && (
                <div className="space-y-4 border-t border-neutral-100 px-5 py-4">
                  {medication.generic.length > 0 && (
                    <div>
                      <p className="text-sm font-semibold text-neutral-600">
                        Active ingredients
                      </p>
                      <div className="mt-1.5 flex flex-wrap gap-2">
                        {medication.generic.map((g) => (
                          <span
                            key={g}
                            className="rounded-full bg-neutral-100 px-3 py-1 text-sm text-neutral-700"
                          >
                            {g}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {medication.instructions && (
                    <div>
                      <p className="text-sm font-semibold text-neutral-600">
                        Instructions
                      </p>
                      <p className="mt-1 text-sm text-neutral-700">
                        {medication.instructions}
                      </p>
                    </div>
                  )}

                  {missedDose && (
                    <div className="flex items-start gap-2 rounded-xl bg-red-50 px-4 py-3 text-red-700">
                      <AlertCircle size={15} className="mt-0.5 shrink-0" />
                      <div className="text-sm">
                        <p className="font-medium">
                          Missed the {missedDose.slotTime} dose
                        </p>
                        <p className="mt-1">{missedDose.guidance.message}</p>
                      </div>
                    </div>
                  )}

                  <div className="flex items-start gap-2 rounded-xl bg-neutral-50 px-4 py-3">
                    <Info size={15} className="mt-0.5 shrink-0 text-neutral-400" />
                    <p className="text-sm text-neutral-600">
                      {entry.explanation}
                    </p>
                  </div>

                  {findings.length > 0 ? (
                    findings.map((finding, idx) => (
                      <div
                        key={idx}
                        className={`flex items-start gap-2 rounded-xl px-4 py-3 ${
                          CLASSIFICATION_STYLE[finding.classification]
                        }`}
                      >
                        <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                        <div className="text-sm">
                          <p>{finding.explanation}</p>
                          {finding.resolution && (
                            <p className="mt-1 font-medium">
                              {finding.resolution}
                            </p>
                          )}
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="flex items-start gap-2 rounded-xl bg-green-50 px-4 py-3 text-green-700">
                      <ShieldCheck size={15} className="mt-0.5 shrink-0" />
                      <p className="text-sm">
                        No timing conflicts found with your other medicines.
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
