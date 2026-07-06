"use client";

import { Loader2, ScanText, Sparkles, Pill } from "lucide-react";

interface Props {
  step: "ocr" | "extracting" | "matching";
}

const STEPS = [
  {
    key: "ocr" as const,
    icon: ScanText,
    label: "Read",
    title: "Reading your prescription",
    description: "Cleaning up the image and scanning the text...",
  },
  {
    key: "extracting" as const,
    icon: Sparkles,
    label: "Understand",
    title: "Understanding the details",
    description: "Identifying medicines, dosages, and instructions...",
  },
  {
    key: "matching" as const,
    icon: Pill,
    label: "Match",
    title: "Matching with the database",
    description: "Finding the exact medicines and checking details...",
  },
];

export default function ProcessingOverlay({ step }: Props) {
  const activeIndex = STEPS.findIndex((s) => s.key === step);
  const active = STEPS[activeIndex];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
      <div className="w-[420px] max-w-[90vw] rounded-[32px] bg-white p-10 text-center shadow-2xl">
        <Loader2 size={52} className="mx-auto animate-spin text-neutral-900" />

        <h2 className="mt-8 text-3xl font-semibold tracking-tight">
          {active.title}
        </h2>

        <p className="mt-4 text-neutral-500">{active.description}</p>

        <div className="mt-10 flex items-center justify-center gap-6">
          {STEPS.map((s, index) => {
            const Icon = s.icon;
            const isDone = index < activeIndex;
            const isActive = index === activeIndex;

            return (
              <div key={s.key} className="flex items-center gap-6">
                <div className="flex flex-col items-center gap-2">
                  <div
                    className={`flex h-11 w-11 items-center justify-center rounded-full transition-colors ${
                      isActive
                        ? "bg-neutral-900 text-white"
                        : isDone
                        ? "bg-green-100 text-green-700"
                        : "bg-neutral-100 text-neutral-300"
                    }`}
                  >
                    <Icon size={20} />
                  </div>
                  <span
                    className={`text-xs font-medium ${
                      isActive ? "text-neutral-900" : "text-neutral-400"
                    }`}
                  >
                    {s.label}
                  </span>
                </div>

                {index < STEPS.length - 1 && (
                  <div
                    className={`h-[2px] w-10 rounded-full transition-colors ${
                      index < activeIndex ? "bg-green-300" : "bg-neutral-200"
                    }`}
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
