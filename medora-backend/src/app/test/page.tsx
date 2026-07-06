"use client";

import { useEffect, useState } from "react";

interface MedicineResult {
  id: string;
  name: string;
  manufacturer: string;
  generic: string[];
}

export default function TestPage() {
  const [query, setQuery] = useState("");
  const [medicines, setMedicines] = useState<MedicineResult[]>([]);

  useEffect(() => {
    if (!query.trim()) {
      setMedicines([]);
      return;
    }

    const controller = new AbortController();

    const timeout = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/medicines/search?q=${encodeURIComponent(query)}`,
          { signal: controller.signal }
        );
        if (!res.ok) return;
        const data = await res.json();
        setMedicines(data.results ?? []);
      } catch {
        // Ignore aborted/failed requests from rapid typing.
      }
    }, 250);

    return () => {
      clearTimeout(timeout);
      controller.abort();
    };
  }, [query]);

  return (
    <main className="mx-auto max-w-4xl p-10">
      <h1 className="text-4xl font-bold">Medicine Search</h1>
      <p className="mt-2 text-neutral-500">
        Dev utility for testing the medicine database directly.
      </p>

      <input
        className="mt-8 w-full rounded-xl border p-4 text-lg"
        placeholder="Crocin"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />

      <div className="mt-8 space-y-4">
        {medicines.map((medicine) => (
          <div
            key={medicine.id}
            className="rounded-2xl border bg-white p-6 shadow-sm"
          >
            <h2 className="text-xl font-semibold">{medicine.name}</h2>
            <p className="mt-2 text-neutral-500">{medicine.manufacturer}</p>
            <p className="mt-2">{medicine.generic.join(", ")}</p>
          </div>
        ))}
      </div>
    </main>
  );
}
