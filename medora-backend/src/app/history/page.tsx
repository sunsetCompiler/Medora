"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, FileText, ChevronRight, Pill } from "lucide-react";

import { getUser } from "@/services/storage";
import {
  getPrescriptionHistory,
  PrescriptionRecord,
} from "@/services/prescriptionHistory";

export default function HistoryPage() {
  const router = useRouter();
  const [records, setRecords] = useState<PrescriptionRecord[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!getUser()) {
      router.replace("/login");
      return;
    }

    setRecords(getPrescriptionHistory());
    setReady(true);
  }, [router]);

  if (!ready) return null;

  return (
    <main className="min-h-screen bg-[#F5F5F3]">
      <div className="mx-auto max-w-3xl px-6 py-10">
        <Link
          href="/dashboard"
          className="mb-10 flex w-fit items-center gap-2 rounded-full border border-neutral-300 bg-white px-5 py-3 text-sm font-medium hover:bg-neutral-100"
        >
          <ArrowLeft size={18} />
          Back
        </Link>

        <p className="text-sm uppercase tracking-[0.35em] text-neutral-500">
          HISTORY
        </p>

        <h1 className="mt-3 text-5xl font-semibold tracking-tight">
          Prescription history
        </h1>

        <p className="mt-4 text-lg text-neutral-600">
          Every prescription you've scanned, kept for reference.
        </p>

        <div className="mt-10 space-y-4">
          {records.length === 0 && (
            <div className="rounded-[28px] bg-white p-10 text-center shadow">
              <FileText size={40} className="mx-auto text-neutral-300" />
              <h3 className="mt-4 text-xl font-semibold">
                No prescriptions yet
              </h3>
              <p className="mt-2 text-neutral-500">
                Scanned prescriptions will show up here.
              </p>
            </div>
          )}

          {records.map((record) => (
            <Link
              key={record.id}
              href={`/history/${record.id}`}
              className="flex items-center gap-4 rounded-[24px] bg-white p-5 shadow transition hover:-translate-y-0.5 hover:shadow-md"
            >
              {record.thumbnailDataUrl ? (
                <img
                  src={record.thumbnailDataUrl}
                  alt=""
                  className="h-16 w-16 shrink-0 rounded-2xl object-cover"
                />
              ) : (
                <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-neutral-100">
                  <Pill size={24} className="text-neutral-400" />
                </div>
              )}

              <div className="min-w-0 flex-1">
                <p className="text-sm text-neutral-500">
                  {new Date(record.uploadedAt).toLocaleDateString(undefined, {
                    year: "numeric",
                    month: "long",
                    day: "numeric",
                  })}
                </p>
                <p className="mt-1 truncate font-medium text-neutral-900">
                  {record.medicines.map((m) => m.name).join(", ") ||
                    "No medicines detected"}
                </p>
                {record.diagnosis && (
                  <p className="mt-1 truncate text-sm text-neutral-500">
                    {record.diagnosis}
                  </p>
                )}
              </div>

              <ChevronRight size={20} className="shrink-0 text-neutral-400" />
            </Link>
          ))}
        </div>
      </div>
    </main>
  );
}
