"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft,
  Check,
  Pencil,
  Trash2,
  Plus,
  Building2,
  Clock,
  CalendarDays,
  Sparkles,
  AlertTriangle,
  Undo2,
  PartyPopper,
  ShieldAlert,
  ExternalLink,
  Loader2,
} from "lucide-react";

import {
  getReviewMedicines,
  saveReviewMedicines,
  clearReviewMedicines,
  reviewToMedication,
  ReviewMedicine,
} from "@/services/reviewStorage";

import { getUser } from "@/services/storage";
import { useMedication } from "@/context/MedicationContext";
import ConfidenceBadge, {
  confidenceTier,
} from "@/components/medication/ConfidenceBadge";
import MedicineAutocomplete, {
  MedicineSuggestion,
} from "@/components/medication/MedicineAutocomplete";
import { findDuplicateIngredients } from "@/lib/safety/duplicateIngredients";
import type { IngredientLabelResult } from "@/lib/safety/types";
import { generateSchedule } from "@/lib/scheduling/generateSchedule";
import { buildSafetySummary } from "@/lib/scheduling/safetySummary";

const FREQUENCY_OPTIONS = [
  "Once daily",
  "Twice daily",
  "Three times daily",
  "Every other day",
  "As needed",
];

function emptyReviewMedicine(): ReviewMedicine {
  return {
    id: crypto.randomUUID(),
    confidence: 100,
    reason: "Manually added",
    medicine: {
      id: crypto.randomUUID(),
      name: "",
      manufacturer: "",
      generic: [],
    },
    dosage: "",
    frequency: "Once daily",
    duration: "",
    instructions: "",
  };
}

export default function ReviewPage() {
  const router = useRouter();
  const { addMedication } = useMedication();

  const [medicines, setMedicines] = useState<ReviewMedicine[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState(false);

  const [lastDeleted, setLastDeleted] = useState<{
    item: ReviewMedicine;
    index: number;
  } | null>(null);

  useEffect(() => {
    if (!getUser()) {
      router.replace("/login");
      return;
    }

    setMedicines(getReviewMedicines());
    setReady(true);
  }, [router]);

  // Auto-dismiss the undo toast.
  useEffect(() => {
    if (!lastDeleted) return;
    const timeout = setTimeout(() => setLastDeleted(null), 6000);
    return () => clearTimeout(timeout);
  }, [lastDeleted]);

  const duplicateGroups = useMemo(
    () =>
      findDuplicateIngredients(
        medicines.map((m) => ({
          name: m.medicine.name,
          generic: m.medicine.generic,
        }))
      ),
    [medicines]
  );

  function duplicateNoteFor(med: ReviewMedicine): string | null {
    const displayName = med.medicine.name || "Untitled medicine";

    for (const ingredient of med.medicine.generic) {
      const group = duplicateGroups.find(
        (g) => g.ingredient.toLowerCase() === ingredient.trim().toLowerCase()
      );
      if (!group) continue;

      const others = group.medicineNames.filter((n) => n !== displayName);
      if (others.length) {
        return `Also contains ${ingredient}, shared with ${others.join(", ")}`;
      }
    }
    return null;
  }

  // All unique active ingredients across the current list, used to
  // fetch openFDA label warnings. Stable key so the effect only
  // re-fetches when the actual ingredient set changes, not on every
  // keystroke while editing an unrelated field.
  const uniqueIngredients = useMemo(() => {
    const set = new Set<string>();
    medicines.forEach((m) =>
      m.medicine.generic.forEach((g) => {
        if (g.trim()) set.add(g.trim());
      })
    );
    return [...set].sort();
  }, [medicines]);

  const ingredientsKey = uniqueIngredients.join("|");

  const [ingredientWarnings, setIngredientWarnings] = useState<
    IngredientLabelResult[]
  >([]);
  const [loadingWarnings, setLoadingWarnings] = useState(false);

  useEffect(() => {
    if (!uniqueIngredients.length) {
      setIngredientWarnings([]);
      return;
    }

    let cancelled = false;
    setLoadingWarnings(true);

    fetch("/api/safety/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ingredients: uniqueIngredients }),
    })
      .then((res) => (res.ok ? res.json() : { results: [] }))
      .then((data) => {
        if (!cancelled) setIngredientWarnings(data.results ?? []);
      })
      .catch(() => {
        if (!cancelled) setIngredientWarnings([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingWarnings(false);
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ingredientsKey]);

  const foundWarningsCount = ingredientWarnings.filter((w) => w.found).length;

  const { interactions } = useMemo(
    () =>
      generateSchedule(
        medicines.map((m) => ({
          id: m.id,
          name: m.medicine.name || "Untitled medicine",
          generic: m.medicine.generic,
          frequency: m.frequency,
          instructions: m.instructions,
        }))
      ),
    [medicines]
  );

  const safetySummary = uniqueIngredients.length
    ? buildSafetySummary(medicines.length, interactions, foundWarningsCount)
    : "";

  function persist(next: ReviewMedicine[]) {
    setMedicines(next);
    saveReviewMedicines(next);
  }

  function handleDelete(id: string) {
    const index = medicines.findIndex((m) => m.id === id);
    if (index === -1) return;

    setLastDeleted({ item: medicines[index], index });
    persist(medicines.filter((m) => m.id !== id));

    if (editingId === id) setEditingId(null);
  }

  function handleUndoDelete() {
    if (!lastDeleted) return;

    const next = [...medicines];
    next.splice(lastDeleted.index, 0, lastDeleted.item);
    persist(next);
    setLastDeleted(null);
  }

  function handleAdd() {
    const blank = emptyReviewMedicine();
    persist([...medicines, blank]);
    setEditingId(blank.id);
    setError("");
  }

  function handleFieldChange(
    id: string,
    field: "name" | "manufacturer" | "generic" | "dosage" | "frequency" | "duration" | "instructions",
    value: string
  ) {
    setMedicines((prev) =>
      prev.map((m) => {
        if (m.id !== id) return m;

        if (field === "name" || field === "manufacturer") {
          return { ...m, medicine: { ...m.medicine, [field]: value } };
        }

        if (field === "generic") {
          return {
            ...m,
            medicine: {
              ...m.medicine,
              generic: value
                .split(",")
                .map((g) => g.trim())
                .filter(Boolean),
            },
          };
        }

        return { ...m, [field]: value };
      })
    );
  }

  function handleAutocompleteSelect(id: string, suggestion: MedicineSuggestion) {
    setMedicines((prev) =>
      prev.map((m) =>
        m.id === id
          ? {
              ...m,
              confidence: 100,
              reason: "Selected from the medicine database",
              medicine: {
                ...m.medicine,
                id: suggestion.id,
                name: suggestion.name,
                manufacturer: suggestion.manufacturer,
                generic: suggestion.generic,
              },
              dosage: m.dosage || suggestion.strengths[0] || "",
            }
          : m
      )
    );
  }

  function handleDoneEditing() {
    saveReviewMedicines(medicines);
    setEditingId(null);
  }

  function handleConfirm() {
    const incomplete = medicines.some((m) => !m.medicine.name.trim());

    if (incomplete) {
      setError("Please give every medicine a name before confirming.");
      return;
    }

    setError("");
    setConfirming(true);

    medicines.forEach((review) => {
      addMedication(reviewToMedication(review));
    });

    clearReviewMedicines();

    setTimeout(() => {
      router.push("/workspace");
    }, 900);
  }

  if (!ready) return null;

  const highCount = medicines.filter(
    (m) => confidenceTier(m.confidence) === "high"
  ).length;
  const needsReviewCount = medicines.length - highCount;

  return (
    <main className="min-h-screen bg-[#F5F5F3]">
      <div className="mx-auto max-w-4xl px-8 py-10">
        <Link
          href="/upload"
          className="inline-flex items-center gap-2 text-neutral-500 hover:text-black"
        >
          <ArrowLeft size={18} />
          Back
        </Link>

        <p className="mt-10 text-sm uppercase tracking-[0.35em] text-neutral-500">
          REVIEW
        </p>

        <h1 className="mt-3 text-5xl font-semibold tracking-tight">
          Confirm your medicines
        </h1>

        <p className="mt-4 max-w-2xl text-lg text-neutral-600">
          We detected the following medicines. Review each one before
          importing it into your medication schedule.
        </p>

        {medicines.length > 0 && (
          <div className="mt-6 flex flex-wrap gap-3">
            <span className="rounded-full bg-neutral-900 px-4 py-2 text-sm font-medium text-white">
              {medicines.length} medicine{medicines.length === 1 ? "" : "s"} detected
            </span>
            {highCount > 0 && (
              <span className="rounded-full bg-green-100 px-4 py-2 text-sm font-medium text-green-700">
                {highCount} confidently matched
              </span>
            )}
            {needsReviewCount > 0 && (
              <span className="rounded-full bg-amber-100 px-4 py-2 text-sm font-medium text-amber-700">
                {needsReviewCount} need{needsReviewCount === 1 ? "s" : ""} your review
              </span>
            )}
          </div>
        )}

        {uniqueIngredients.length > 0 && (
          <div className="mt-8 rounded-[28px] border border-neutral-200 bg-white p-7">
            <div className="flex items-center gap-2">
              <ShieldAlert size={20} className="text-neutral-700" />
              <h2 className="text-xl font-semibold">Safety check</h2>
            </div>

            {duplicateGroups.length > 0 && (
              <div className="mt-4 space-y-2">
                {duplicateGroups.map((group) => (
                  <div
                    key={group.ingredient}
                    className="flex items-start gap-2 rounded-2xl bg-amber-50 px-4 py-3 text-amber-800"
                  >
                    <AlertTriangle size={16} className="mt-0.5 shrink-0" />
                    <span>
                      <strong>{group.ingredient}</strong> appears in{" "}
                      {group.medicineNames.join(", ")}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {(() => {
              const timingFindings = interactions.filter(
                (i) =>
                  !duplicateGroups.some((g) =>
                    i.ingredientsInvolved.includes(g.ingredient)
                  )
              );

              if (!timingFindings.length) return null;

              return (
                <div className="mt-4 space-y-2">
                  {timingFindings.map((finding, idx) => (
                    <div
                      key={idx}
                      className={`flex items-start gap-2 rounded-2xl px-4 py-3 ${
                        finding.classification === "timing-resolvable"
                          ? "bg-green-50 text-green-800"
                          : "bg-amber-50 text-amber-800"
                      }`}
                    >
                      <AlertTriangle size={16} className="mt-0.5 shrink-0" />
                      <div>
                        <p>
                          <strong>{finding.medicineNames.join(" + ")}:</strong>{" "}
                          {finding.explanation}
                        </p>
                        {finding.resolution && (
                          <p className="mt-1 text-sm font-medium">
                            {finding.resolution}
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              );
            })()}

            {loadingWarnings ? (
              <div className="mt-4 flex items-center gap-2 text-neutral-500">
                <Loader2 size={16} className="animate-spin" />
                Checking official FDA label information...
              </div>
            ) : (
              ingredientWarnings.some((w) => w.found) && (
                <div className="mt-4 space-y-3">
                  {ingredientWarnings
                    .filter((w) => w.found)
                    .map((warning) => (
                      <details
                        key={warning.ingredient}
                        className="rounded-2xl border border-neutral-200 px-4 py-3"
                      >
                        <summary className="cursor-pointer font-medium text-neutral-800">
                          {warning.ingredient} — official label information
                        </summary>
                        <div className="mt-3 space-y-3">
                          {warning.sections.map((section) => (
                            <div key={section.label}>
                              <p className="text-sm font-semibold text-neutral-600">
                                {section.label}
                              </p>
                              <p className="mt-1 text-sm text-neutral-600">
                                {section.text}
                              </p>
                            </div>
                          ))}
                          {warning.sourceUrl && (
                            <a
                              href={warning.sourceUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 text-sm font-medium text-neutral-900 underline"
                            >
                              View source label on DailyMed
                              <ExternalLink size={14} />
                            </a>
                          )}
                        </div>
                      </details>
                    ))}
                </div>
              )
            )}

            {safetySummary && (
              <p className="mt-5 text-sm text-neutral-500">{safetySummary}</p>
            )}
          </div>
        )}

        <div className="mt-10 space-y-6">
          {medicines.length === 0 && (
            <div className="rounded-[28px] bg-white p-10 text-center shadow">
              <h3 className="text-xl font-semibold">No medicines to review</h3>
              <p className="mt-3 text-neutral-500">
                Scan a prescription or add a medicine manually.
              </p>
            </div>
          )}

          <AnimatePresence initial={false}>
            {medicines.map((medicine) => {
              const isEditing = editingId === medicine.id;
              const tier = confidenceTier(medicine.confidence);
              const note = duplicateNoteFor(medicine);

              return (
                <motion.div
                  key={medicine.id}
                  layout
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                  transition={{ duration: 0.25 }}
                  className="rounded-[28px] bg-white p-7 shadow"
                >
                  {isEditing ? (
                    <div className="space-y-4">
                      <div>
                        <label className="text-sm font-medium">Name</label>
                        <div className="mt-1">
                          <MedicineAutocomplete
                            value={medicine.medicine.name}
                            onChange={(value) =>
                              handleFieldChange(medicine.id, "name", value)
                            }
                            onSelect={(suggestion) =>
                              handleAutocompleteSelect(medicine.id, suggestion)
                            }
                            placeholder="Start typing a medicine name..."
                          />
                        </div>
                      </div>

                      <div>
                        <label className="text-sm font-medium">
                          Manufacturer
                        </label>
                        <input
                          value={medicine.medicine.manufacturer}
                          onChange={(e) =>
                            handleFieldChange(
                              medicine.id,
                              "manufacturer",
                              e.target.value
                            )
                          }
                          className="mt-1 w-full rounded-xl border border-neutral-300 px-4 py-3 outline-none focus:border-black"
                        />
                      </div>

                      <div>
                        <label className="text-sm font-medium">
                          Generic composition (comma separated)
                        </label>
                        <input
                          value={medicine.medicine.generic.join(", ")}
                          onChange={(e) =>
                            handleFieldChange(
                              medicine.id,
                              "generic",
                              e.target.value
                            )
                          }
                          className="mt-1 w-full rounded-xl border border-neutral-300 px-4 py-3 outline-none focus:border-black"
                        />
                      </div>

                      <div className="grid gap-4 sm:grid-cols-2">
                        <div>
                          <label className="text-sm font-medium">
                            Dosage
                          </label>
                          <input
                            placeholder="e.g. 500mg"
                            value={medicine.dosage}
                            onChange={(e) =>
                              handleFieldChange(
                                medicine.id,
                                "dosage",
                                e.target.value
                              )
                            }
                            className="mt-1 w-full rounded-xl border border-neutral-300 px-4 py-3 outline-none focus:border-black"
                          />
                        </div>

                        <div>
                          <label className="text-sm font-medium">
                            Frequency
                          </label>
                          <select
                            value={medicine.frequency}
                            onChange={(e) =>
                              handleFieldChange(
                                medicine.id,
                                "frequency",
                                e.target.value
                              )
                            }
                            className="mt-1 w-full rounded-xl border border-neutral-300 px-4 py-3 outline-none focus:border-black"
                          >
                            {FREQUENCY_OPTIONS.map((option) => (
                              <option key={option} value={option}>
                                {option}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="grid gap-4 sm:grid-cols-2">
                        <div>
                          <label className="text-sm font-medium">
                            Duration
                          </label>
                          <input
                            placeholder="e.g. 5 days"
                            value={medicine.duration ?? ""}
                            onChange={(e) =>
                              handleFieldChange(
                                medicine.id,
                                "duration",
                                e.target.value
                              )
                            }
                            className="mt-1 w-full rounded-xl border border-neutral-300 px-4 py-3 outline-none focus:border-black"
                          />
                        </div>

                        <div>
                          <label className="text-sm font-medium">
                            Instructions
                          </label>
                          <input
                            placeholder="e.g. Take after meals"
                            value={medicine.instructions}
                            onChange={(e) =>
                              handleFieldChange(
                                medicine.id,
                                "instructions",
                                e.target.value
                              )
                            }
                            className="mt-1 w-full rounded-xl border border-neutral-300 px-4 py-3 outline-none focus:border-black"
                          />
                        </div>
                      </div>

                      <button
                        onClick={handleDoneEditing}
                        className="flex items-center gap-2 rounded-full bg-neutral-900 px-6 py-3 font-medium text-white hover:bg-black"
                      >
                        <Check size={18} />
                        Done
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-start justify-between gap-4">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-3">
                            <h2 className="text-2xl font-semibold">
                              {medicine.medicine.name || "Untitled medicine"}
                            </h2>
                            <ConfidenceBadge confidence={medicine.confidence} />
                          </div>

                          {medicine.medicine.manufacturer && (
                            <div className="mt-3 flex items-center gap-2 text-neutral-500">
                              <Building2 size={16} />
                              <span>{medicine.medicine.manufacturer}</span>
                            </div>
                          )}

                          {medicine.medicine.generic.length > 0 && (
                            <div className="mt-3 flex flex-wrap gap-2">
                              {medicine.medicine.generic.map((ingredient) => (
                                <span
                                  key={ingredient}
                                  className="rounded-full bg-neutral-100 px-3 py-1 text-sm text-neutral-700"
                                >
                                  {ingredient}
                                </span>
                              ))}
                            </div>
                          )}

                          {(medicine.dosage ||
                            medicine.frequency ||
                            medicine.duration) && (
                            <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-neutral-700">
                              {medicine.dosage && (
                                <span>{medicine.dosage}</span>
                              )}
                              {medicine.frequency && (
                                <span className="flex items-center gap-1.5">
                                  <Clock size={15} className="text-neutral-400" />
                                  {medicine.frequency}
                                </span>
                              )}
                              {medicine.duration && (
                                <span className="flex items-center gap-1.5">
                                  <CalendarDays
                                    size={15}
                                    className="text-neutral-400"
                                  />
                                  {medicine.duration}
                                </span>
                              )}
                            </div>
                          )}

                          {medicine.instructions && (
                            <p className="mt-2 text-neutral-600">
                              {medicine.instructions}
                            </p>
                          )}

                          {medicine.reason && (
                            <p className="mt-3 flex items-start gap-1.5 text-sm italic text-neutral-500">
                              <Sparkles
                                size={14}
                                className="mt-0.5 shrink-0 text-neutral-400"
                              />
                              {medicine.reason}
                            </p>
                          )}

                          {note && (
                            <p className="mt-2 flex items-start gap-1.5 text-sm text-amber-700">
                              <AlertTriangle
                                size={14}
                                className="mt-0.5 shrink-0"
                              />
                              {note}
                            </p>
                          )}
                        </div>

                        <div
                          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${
                            tier === "high"
                              ? "bg-green-100 text-green-600"
                              : tier === "medium"
                              ? "bg-amber-100 text-amber-600"
                              : "bg-red-100 text-red-600"
                          }`}
                        >
                          <Check size={20} />
                        </div>
                      </div>

                      <div className="mt-8 flex gap-4">
                        <button
                          onClick={() => setEditingId(medicine.id)}
                          className="flex items-center gap-2 rounded-full border border-neutral-300 px-5 py-3 hover:bg-neutral-100"
                        >
                          <Pencil size={18} />
                          Edit
                        </button>

                        <button
                          onClick={() => handleDelete(medicine.id)}
                          className="flex items-center gap-2 rounded-full border border-red-200 px-5 py-3 text-red-600 hover:bg-red-50"
                        >
                          <Trash2 size={18} />
                          Delete
                        </button>
                      </div>
                    </>
                  )}
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>

        <button
          onClick={handleAdd}
          className="mt-8 flex items-center gap-2 rounded-full border border-neutral-300 bg-white px-6 py-4 hover:bg-neutral-100"
        >
          <Plus size={18} />
          Add Medicine
        </button>

        {error && (
          <div className="mt-6 rounded-2xl bg-red-50 px-6 py-4 text-red-700">
            {error}
          </div>
        )}

        <button
          onClick={handleConfirm}
          disabled={medicines.length === 0 || confirming}
          className="mt-8 flex w-full items-center justify-center gap-2 rounded-full bg-neutral-900 py-5 text-center text-lg font-medium text-white transition hover:scale-[1.01] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {confirming ? (
            <>
              <PartyPopper size={20} />
              Imported! Taking you to your workspace...
            </>
          ) : (
            "Confirm & Generate Schedule"
          )}
        </button>
      </div>

      <AnimatePresence>
        {lastDeleted && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            className="fixed bottom-8 left-1/2 z-50 flex -translate-x-1/2 items-center gap-4 rounded-full bg-neutral-900 px-6 py-4 text-white shadow-2xl"
          >
            <span>
              Removed {lastDeleted.item.medicine.name || "medicine"}
            </span>
            <button
              onClick={handleUndoDelete}
              className="flex items-center gap-1.5 rounded-full bg-white/10 px-4 py-2 font-medium hover:bg-white/20"
            >
              <Undo2 size={16} />
              Undo
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  );
}
