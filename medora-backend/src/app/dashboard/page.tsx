"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  Pill,
  Upload,
  Clock3,
  ChevronRight,
  LogOut,
  FileText,
} from "lucide-react";

import {
  getUser,
  logout,
  UserData,
} from "@/services/storage";

import { useMedication } from "@/context/MedicationContext";
import { generateSchedule } from "@/lib/scheduling/generateSchedule";
import { buildSafetySummary } from "@/lib/scheduling/safetySummary";

import { useRouter } from "next/navigation";

export default function DashboardPage() {
  const router = useRouter();

  const { medications, clearMedications } = useMedication();

  const [user, setUser] = useState<UserData | null>(null);

  useEffect(() => {
    const currentUser = getUser();

    if (!currentUser) {
      router.replace("/login");
      return;
    }

    setUser(currentUser);
  }, [router]);

  if (!user) return null;

  const completed = medications.filter(
    (m) => m.completed
  ).length;

  const total = medications.length;

  const nextMedication = medications.find(
    (m) => !m.completed
  );

  const { interactions } = generateSchedule(
    medications.map((m) => ({
      id: m.id,
      name: m.name,
      generic: m.generic,
      frequency: m.frequency,
      instructions: m.instructions,
    }))
  );

  const safetySummary = buildSafetySummary(medications.length, interactions);

  function handleLogout() {
    logout();
    clearMedications();
    router.replace("/");
  }

  return (
    <main className="min-h-screen bg-[#F5F5F3]">

      <div className="mx-auto max-w-5xl px-8 py-10">

        <div className="flex items-center justify-between">

          <div>

            <p className="text-sm uppercase tracking-[0.35em] text-neutral-500">
              Welcome Back
            </p>

            <h1 className="mt-3 text-5xl font-semibold tracking-tight">
              {user.name}
            </h1>

            <p className="mt-4 text-lg text-neutral-600">
              {user.email}
            </p>

          </div>

          <button
            onClick={handleLogout}
            className="flex items-center gap-2 rounded-full border border-neutral-300 bg-white px-5 py-3 hover:bg-neutral-100"
          >
            <LogOut size={18} />
            Logout
          </button>

        </div>

        <div className="mt-10 rounded-[36px] bg-neutral-900 p-8 text-white shadow-xl">

          <p className="text-sm uppercase tracking-[0.3em] text-neutral-400">
            TODAY'S PROGRESS
          </p>

          <h2 className="mt-4 text-5xl font-semibold">
            {completed} / {total}
          </h2>

          <div className="mt-6 h-3 overflow-hidden rounded-full bg-white/10">

            <div
              className="h-full rounded-full bg-green-400 transition-all"
              style={{
                width:
                  total === 0
                    ? "0%"
                    : `${(completed / total) * 100}%`,
              }}
            />

          </div>

          <p className="mt-4 text-neutral-300">
            {total === 0
              ? "No medicines imported yet."
              : `${total - completed} medications remaining today.`}
          </p>

        </div>

        <div className="mt-10 grid gap-8 md:grid-cols-2">

          <Link
            href="/workspace"
            className="group rounded-[36px] bg-neutral-900 p-8 text-white transition hover:scale-[1.02]"
          >
            <Clock3 size={40} />

            <h2 className="mt-8 text-3xl font-semibold">
              Open Workspace
            </h2>

            <p className="mt-3 text-neutral-300">
              Track today's medications.
            </p>

            <div className="mt-8 flex items-center gap-2">
              Continue
              <ChevronRight size={18} />
            </div>

          </Link>

          <Link
            href="/upload"
            className="group rounded-[36px] bg-white p-8 shadow transition hover:scale-[1.02]"
          >
            <Upload size={40} />

            <h2 className="mt-8 text-3xl font-semibold">
              Import Prescription
            </h2>

            <p className="mt-3 text-neutral-600">
              Scan a new prescription or update your current medication schedule.
            </p>

            <div className="mt-8 flex items-center gap-2">
              Start
              <ChevronRight size={18} />
            </div>

          </Link>

        </div>

        <Link
          href="/history"
          className="mt-6 flex items-center justify-between rounded-[28px] bg-white p-6 shadow transition hover:-translate-y-0.5 hover:shadow-md"
        >
          <div className="flex items-center gap-3">
            <FileText size={24} className="text-neutral-500" />
            <span className="font-medium text-neutral-900">
              Prescription history
            </span>
          </div>
          <ChevronRight size={18} className="text-neutral-400" />
        </Link>

        <div className="mt-10 rounded-[36px] bg-white p-8 shadow">

          <div className="flex items-center gap-3">

            <Pill className="text-green-600" />

            <div>

              <p className="text-sm uppercase tracking-[0.3em] text-neutral-500">
                NEXT MEDICATION
              </p>

              <h3 className="mt-2 text-2xl font-semibold">

                {nextMedication
                  ? nextMedication.name
                  : "You're all done today 🎉"}

              </h3>

              {nextMedication && (

                <p className="mt-2 text-neutral-500">

                  {nextMedication.dosage}

                  {nextMedication.dosage && nextMedication.frequency
                    ? " • "
                    : ""}

                  {nextMedication.frequency}

                </p>

              )}

            </div>

          </div>

        </div>

        {safetySummary && (
          <div className="mt-10 rounded-[36px] bg-white p-8 shadow">
            <p className="text-sm uppercase tracking-[0.3em] text-neutral-500">
              RECENT SAFETY SUMMARY
            </p>
            <p className="mt-3 text-neutral-600">{safetySummary}</p>
          </div>
        )}

      </div>

    </main>
  );
}
