"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Upload } from "lucide-react";

import { getUser } from "@/services/storage";
import ProgressCard from "@/components/workspace/ProgressCard";
import TodaySchedule from "@/components/schedule/TodaySchedule";
import MedicationTimeline from "@/components/workspace/MedicationTimeline";

export default function WorkspacePage() {
  const router = useRouter();

  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!getUser()) {
      router.replace("/login");
      return;
    }

    setReady(true);
  }, [router]);

  if (!ready) return null;

  return (
    <main className="min-h-screen bg-[#F5F5F3]">
      <div className="mx-auto max-w-3xl px-6 py-10">

        <div className="flex items-center justify-between">

          <Link
            href="/dashboard"
            className="flex w-fit items-center gap-2 rounded-full border border-neutral-300 bg-white px-5 py-3 text-sm font-medium hover:bg-neutral-100"
          >
            <ArrowLeft size={18} />
            Back
          </Link>

          <Link
            href="/upload"
            className="flex items-center gap-2 rounded-full bg-neutral-900 px-5 py-3 text-sm font-medium text-white transition hover:scale-105"
          >
            <Upload size={16} />
            Add Prescription
          </Link>

        </div>

        <p className="mt-10 text-sm uppercase tracking-[0.35em] text-neutral-500">
          WORKSPACE
        </p>

        <h1 className="mt-3 text-5xl font-semibold tracking-tight">
          Your medications
        </h1>

        <div className="mt-10">
          <ProgressCard />
        </div>

        <div className="mt-10">
          <TodaySchedule />
        </div>

        <div className="mt-10">
          <MedicationTimeline />
        </div>

      </div>
    </main>
  );
}
