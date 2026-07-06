"use client";

import Card from "@/components/shared/Card";
import { useMedication } from "@/context/MedicationContext";

export default function TodaySchedule() {
  const { medications, toggleCompleted } = useMedication();

  const today = new Date();

  const formattedDate =
    today.toLocaleDateString("en-US", {
      weekday: "long",
      month: "long",
      day: "numeric",
    });

  return (
    <Card>

      <h2 className="text-2xl font-semibold">
        Today's Schedule
      </h2>

      <p className="text-sm uppercase tracking-[0.3em] text-neutral-500">
        {formattedDate}
      </p>

      <div className="mt-8 space-y-6">

        {medications.length === 0 && (

          <div className="rounded-2xl bg-neutral-100 p-8 text-center">

            <h3 className="text-xl font-semibold">
              No medications yet
            </h3>

            <p className="mt-3 text-neutral-500">
              Scan a prescription to get started.
            </p>

          </div>

        )}

        {medications.map((medicine) => (

          <div
            key={medicine.id}
            className="rounded-3xl border p-6"
          >

            <div className="flex items-start justify-between">

              <div>

                <h3 className="text-2xl font-semibold">
                  {medicine.name}
                </h3>

                {medicine.generic.length > 0 && (
                  <p className="mt-2 text-neutral-500">
                    {medicine.generic.join(", ")}
                  </p>
                )}

                {medicine.dosage && (
                  <p className="mt-2">
                    {medicine.dosage}
                  </p>
                )}

                {medicine.frequency && (
                  <p className="mt-1 text-neutral-500">
                    {medicine.frequency}
                    {medicine.duration ? ` • ${medicine.duration}` : ""}
                  </p>
                )}

                {medicine.instructions && (

                  <p className="mt-3 text-sm italic text-neutral-500">

                    {medicine.instructions}

                  </p>

                )}

              </div>

              <button
                onClick={() =>
                  toggleCompleted(medicine.id)
                }
                className={`rounded-full px-5 py-3 font-medium transition ${
                  medicine.completed
                    ? "bg-green-500 text-white"
                    : "bg-neutral-900 text-white"
                }`}
              >
                {medicine.completed
                  ? "Completed"
                  : "Mark Taken"}
              </button>

            </div>

          </div>

        ))}

      </div>

    </Card>
  );
}
