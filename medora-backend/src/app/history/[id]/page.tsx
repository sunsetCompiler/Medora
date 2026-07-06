"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  Trash2,
  Stethoscope,
  Building2,
  ClipboardList,
  Clock,
} from "lucide-react";

import { getUser } from "@/services/storage";
import {
  getPrescriptionById,
  deletePrescriptionRecord,
  PrescriptionRecord,
} from "@/services/prescriptionHistory";

export default function HistoryDetailPage() {
  const router = useRouter();
  const params = useParams<{ id: string }>();

  const [record, setRecord] = useState<PrescriptionRecord | null>(null);
  const [ready, setReady] = useState(false);
  const [showOcrText, setShowOcrText] = useState(false);

  useEffect(() => {
    if (!getUser()) {
      router.replace("/login");
      return;
    }

    setRecord(getPrescriptionById(params.id));
    setReady(true);
  }, [router, params.id]);

  if (!ready) return null;

  if (!record) {
    return (
      <main className="min-h-screen bg-[#F5F5F3]">
        <div className="mx-auto max-w-3xl px-6 py-10">
          <Link
            href="/history"
            className="mb-10 flex w-fit items-center gap-2 rounded-full border border-neutral-300 bg-white px-5 py-3 text-sm font-medium hover:bg-neutral-100"
          >
            <ArrowLeft size={18} />
            Back
          </Link>
          <div className="rounded-[28px] bg-white p-10 text-center shadow">
            <h3 className="text-xl font-semibold">Prescription not found</h3>
            <p className="mt-2 text-neutral-500">
              It may have been removed from history.
            </p>
          </div>
        </div>
      </main>
    );
  }

  function handleDelete() {
    if (!record) return;
    deletePrescriptionRecord(record.id);
    router.push("/history");
  }

  return (
    <main className="min-h-screen bg-[#F5F5F3]">
      <div className="mx-auto max-w-3xl px-6 py-10">
        <div className="flex items-center justify-between">
          <Link
            href="/history"
            className="flex w-fit items-center gap-2 rounded-full border border-neutral-300 bg-white px-5 py-3 text-sm font-medium hover:bg-neutral-100"
          >
            <ArrowLeft size={18} />
            Back
          </Link>

          <button
            onClick={handleDelete}
            className="flex items-center gap-2 rounded-full border border-red-200 bg-white px-5 py-3 text-sm font-medium text-red-600 hover:bg-red-50"
          >
            <Trash2 size={16} />
            Delete
          </button>
        </div>

        <p className="mt-10 text-sm uppercase tracking-[0.35em] text-neutral-500">
          {new Date(record.uploadedAt).toLocaleDateString(undefined, {
            year: "numeric",
            month: "long",
            day: "numeric",
          })}
        </p>

        <h1 className="mt-3 text-4xl font-semibold tracking-tight">
          Prescription details
        </h1>

        {record.thumbnailDataUrl && (
          <img
            src={record.thumbnailDataUrl}
            alt="Prescription"
            className="mt-8 max-h-64 rounded-3xl object-contain shadow"
          />
        )}

        {(record.doctorName || record.clinicName || record.diagnosis) && (
          <div className="mt-8 grid gap-3 rounded-[24px] bg-white p-6 shadow sm:grid-cols-3">
            {record.doctorName && (
              <div className="flex items-center gap-2">
                <Stethoscope size={16} className="text-neutral-400" />
                <span className="text-sm text-neutral-700">
                  {record.doctorName}
                </span>
              </div>
            )}
            {record.clinicName && (
              <div className="flex items-center gap-2">
                <Building2 size={16} className="text-neutral-400" />
                <span className="text-sm text-neutral-700">
                  {record.clinicName}
                </span>
              </div>
            )}
            {record.diagnosis && (
              <div className="flex items-center gap-2">
                <ClipboardList size={16} className="text-neutral-400" />
                <span className="text-sm text-neutral-700">
                  {record.diagnosis}
                </span>
              </div>
            )}
          </div>
        )}

        {record.safetySummary && (
          <div className="mt-8 rounded-[24px] bg-white p-6 shadow">
            <p className="text-sm font-semibold text-neutral-600">
              Safety summary
            </p>
            <p className="mt-2 text-neutral-700">{record.safetySummary}</p>
          </div>
        )}

        <div className="mt-8 space-y-4">
          <h2 className="text-xl font-semibold">Medicines</h2>

          {record.medicines.map((med, idx) => {
            const scheduleEntry = record.schedule[idx];

            return (
              <div key={idx} className="rounded-[24px] bg-white p-6 shadow">
                <h3 className="text-lg font-semibold">{med.name}</h3>
                <p className="mt-1 text-sm text-neutral-500">
                  {med.manufacturer}
                </p>

                {med.generic.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {med.generic.map((g) => (
                      <span
                        key={g}
                        className="rounded-full bg-neutral-100 px-3 py-1 text-sm text-neutral-700"
                      >
                        {g}
                      </span>
                    ))}
                  </div>
                )}

                <p className="mt-3 text-neutral-700">
                  {[med.dosage, med.frequency, med.duration]
                    .filter(Boolean)
                    .join(" • ")}
                </p>

                {med.instructions && (
                  <p className="mt-1 text-neutral-500">{med.instructions}</p>
                )}

                {scheduleEntry && (
                  <div className="mt-4 flex items-start gap-2 rounded-xl bg-neutral-50 px-4 py-3">
                    <Clock size={15} className="mt-0.5 shrink-0 text-neutral-400" />
                    <div className="text-sm text-neutral-600">
                      <p>
                        {scheduleEntry.flexible
                          ? "As needed"
                          : scheduleEntry.slots
                              .map((s) => `${s.label} ${s.time}`)
                              .join(" · ")}
                      </p>
                      <p className="mt-1">{scheduleEntry.explanation}</p>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <button
          onClick={() => setShowOcrText((v) => !v)}
          className="mt-8 text-sm font-medium text-neutral-500 underline"
        >
          {showOcrText ? "Hide" : "Show"} raw scanned text
        </button>

        {showOcrText && (
          <pre className="mt-3 whitespace-pre-wrap rounded-[24px] bg-white p-6 text-sm text-neutral-600 shadow">
            {record.ocrText}
          </pre>
        )}
      </div>
    </main>
  );
}
