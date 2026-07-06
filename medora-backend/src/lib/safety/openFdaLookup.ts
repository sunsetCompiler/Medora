import "server-only";
import type { LabelSection, IngredientLabelResult } from "./types";

export type { LabelSection, IngredientLabelResult };

/**
 * NLM's RxNav Drug-Drug Interaction API (the classic free source most
 * tutorials point to) was permanently discontinued by NLM on
 * January 2, 2024 — it relied on a DrugBank feed that is no longer
 * licensed for that use. There is currently no free, structured,
 * severity-rated drug interaction database publicly available.
 *
 * What IS still free and active is openFDA's drug label API, which
 * exposes the FDA's own Structured Product Label text (prose, written
 * by the manufacturer and reviewed by FDA) for sections like
 * "Drug Interactions", "Warnings", "Contraindications", and
 * "Pregnancy". This module surfaces that text with a citation back to
 * the source label. It does NOT parse the prose into structured
 * drug-pairs or assign a severity level — that would mean inventing
 * a clinical judgment openFDA itself doesn't provide.
 */

const BASE_URL = "https://api.fda.gov/drug/label.json";

/**
 * A handful of well-known INN/BAN <-> USAN naming differences. This is
 * just international nonproprietary-name terminology (a documented,
 * uncontroversial fact — not a clinical judgment), needed because
 * openFDA labels use US-approved names.
 */
const US_NAME_ALIASES: Record<string, string> = {
  paracetamol: "acetaminophen",
  salbutamol: "albuterol",
  frusemide: "furosemide",
  adrenaline: "epinephrine",
  noradrenaline: "norepinephrine",
  "glyceryl trinitrate": "nitroglycerin",
};

const SECTION_FIELDS: Array<{ field: string; label: string }> = [
  { field: "boxed_warning", label: "Boxed warning" },
  { field: "drug_interactions", label: "Drug interactions" },
  { field: "contraindications", label: "Contraindications" },
  { field: "warnings", label: "Warnings" },
  { field: "warnings_and_cautions", label: "Warnings and cautions" },
  { field: "pregnancy", label: "Pregnancy" },
  { field: "pregnancy_or_breast_feeding", label: "Pregnancy or breastfeeding" },
];

const MAX_SECTION_LENGTH = 700;

// Cached per server process — openFDA content changes rarely, and this
// avoids repeat network calls for the same ingredient within a process.
const cache = new Map<string, IngredientLabelResult>();

function toSearchName(ingredient: string): string {
  const normalized = ingredient.trim().toLowerCase();
  return US_NAME_ALIASES[normalized] ?? ingredient.trim();
}

function truncate(text: string): string {
  if (text.length <= MAX_SECTION_LENGTH) return text;
  return text.slice(0, MAX_SECTION_LENGTH).trim() + "…";
}

interface OpenFdaLabelRecord {
  boxed_warning?: string[];
  drug_interactions?: string[];
  contraindications?: string[];
  warnings?: string[];
  warnings_and_cautions?: string[];
  pregnancy?: string[];
  pregnancy_or_breast_feeding?: string[];
  openfda?: {
    spl_set_id?: string[];
    substance_name?: string[];
  };
}

async function queryOpenFDA(
  field: "substance_name" | "generic_name",
  name: string
): Promise<OpenFdaLabelRecord | null> {
  const url = `${BASE_URL}?search=openfda.${field}:"${encodeURIComponent(
    name
  )}"&limit=1`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6000);

  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;

    const data = await res.json();
    const record = data?.results?.[0] as OpenFdaLabelRecord | undefined;
    return record ?? null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Looks up FDA label sections for a single active ingredient. Returns
 * `found: false` (never throws) when openFDA has no matching label or
 * the request fails — callers should treat that as "no official
 * warning text available", not as an error.
 */
export async function lookupIngredientLabel(
  ingredient: string
): Promise<IngredientLabelResult> {
  const cacheKey = ingredient.trim().toLowerCase();
  if (!cacheKey) {
    return { ingredient, found: false, sections: [] };
  }

  const cached = cache.get(cacheKey);
  if (cached) return cached;

  const searchName = toSearchName(ingredient);

  let record = await queryOpenFDA("substance_name", searchName);
  if (!record) record = await queryOpenFDA("generic_name", searchName);

  if (!record) {
    const result: IngredientLabelResult = {
      ingredient,
      found: false,
      sections: [],
    };
    cache.set(cacheKey, result);
    return result;
  }

  const sections: LabelSection[] = [];
  for (const { field, label } of SECTION_FIELDS) {
    const value = (record as Record<string, unknown>)[field];
    if (
      Array.isArray(value) &&
      value.length > 0 &&
      typeof value[0] === "string"
    ) {
      sections.push({ label, text: truncate(value[0]) });
    }
  }

  const splSetId = record.openfda?.spl_set_id?.[0];
  const sourceUrl = splSetId
    ? `https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=${splSetId}`
    : undefined;

  const result: IngredientLabelResult = {
    ingredient,
    found: sections.length > 0,
    sections,
    sourceUrl,
  };

  cache.set(cacheKey, result);
  return result;
}

/** Looks up multiple ingredients in parallel. */
export async function lookupIngredientLabels(
  ingredients: string[]
): Promise<IngredientLabelResult[]> {
  const unique = [
    ...new Set(ingredients.map((i) => i.trim()).filter(Boolean)),
  ];
  return Promise.all(unique.map(lookupIngredientLabel));
}
