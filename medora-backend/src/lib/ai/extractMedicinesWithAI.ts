import "server-only";

import Anthropic from "@anthropic-ai/sdk";
import { heuristicExtract, type HeuristicCandidate } from "./heuristicExtraction";
import { decodeVisionEnvelope } from "@/lib/ocr/visionEnvelope";
import type { ExtractedMedicineLine, ExtractedPrescriptionMeta } from "./types";

/**
 * Anthropic's ONLY job here is to fill in structured fields on lines
 * the heuristic has already identified as candidate medicines. It never
 * sees the full OCR block, never decides what counts as a medicine, and
 * is never asked for — or trusted for — the medicine name itself. See
 * extractMedicinesWithAI() below for how that's enforced structurally,
 * not just by prompt wording.
 */
const FIELD_SYSTEM_PROMPT = `You receive OCR candidate medicine lines from a printed prescription.

Each line has already been identified by a separate step as a probable medicine line. That decision is final and not yours to make.

CRITICAL RULES

- Do NOT decide whether a line is a medicine.
- Do NOT invent medicines.
- Do NOT spell-correct medicine names.
- Do NOT infer medicine names.
- Do NOT expand abbreviated medicine names.
- Do NOT add lines, remove lines, or reorder lines.
- Do NOT include a medicine name anywhere in your response — only the fields listed below.

For each numbered input line, extract ONLY:
- dosage (quantity per dose, e.g. "1 tablet", "2 tsp")
- strength (e.g. "500mg")
- frequency (e.g. "twice daily", "1-0-1", "BD")
- duration (e.g. "5 days")
- instructions (e.g. "after food")

Omit any field that is not clearly present on that line. Never guess.

Return JSON only, in exactly this shape:
{"items": [{"index": 0, "dosage": "...", "strength": "...", "frequency": "...", "duration": "...", "instructions": "..."}]}

"index" must match the number printed in front of each input line. Return exactly one object per input line — never more, never fewer.`;

/**
 * A separate, narrowly-scoped call for prescription-level metadata only.
 * This is the one place the full OCR text is still shown to Anthropic —
 * deliberately, since doctor/clinic/diagnosis lines are rarely also
 * candidate medicine lines. It carries none of the medicine-hallucination
 * risk the rest of this file exists to eliminate, because its output is
 * never treated as a medicine and is never merged into the medicines list.
 */
const META_SYSTEM_PROMPT = `You read OCR text from a printed prescription.

Your ONLY job is to extract prescription-level metadata, if clearly present:
- doctorName
- clinicName
- diagnosis

Do NOT list, identify, name, or mention any medicines. Do NOT invent a value you are not confident about — omit the field instead.

Return JSON only, e.g. {"doctorName": "...", "clinicName": "...", "diagnosis": "..."}. Omit any key you can't confidently find.`;

function stripCodeFences(text: string): string {
  const trimmed = text.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/);
  return fenced ? fenced[1] : trimmed;
}

// Generous enough for any legitimate value here (doctor/clinic name,
// diagnosis phrase, dosage instruction) while still bounding the worst
// case: nothing stops adversarial text baked into a photo (e.g. an
// injected instruction hidden in a "diagnosis" line) from surviving
// unbounded into these fields today — they're only checked for being a
// non-empty string, with no length cap. This is a narrow, low-likelihood
// (a human reviews the extraction on-screen before it's saved) but real
// second-order risk: these fields are persisted to Firestore and later
// re-injected verbatim into a DIFFERENT LLM call's prompt via
// /api/assistant/chat's buildContext(). A bound here doesn't require
// understanding or filtering content, just capping its size.
const MAX_FIELD_LENGTH = 300;

function cleanString(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return trimmed.length > MAX_FIELD_LENGTH ? trimmed.slice(0, MAX_FIELD_LENGTH) : trimmed;
}

/** The only fields Anthropic is ever allowed to contribute — deliberately excludes any name field. */
interface FieldUpdate {
  index: number;
  dosage?: string;
  strength?: string;
  duration?: string;
  frequency?: string;
  instructions?: string;
}

function isCandidateIndex(index: unknown, candidateCount: number): index is number {
  return typeof index === "number" && Number.isInteger(index) && index >= 0 && index < candidateCount;
}

/**
 * Parses Anthropic's field response defensively: any item with a
 * missing/out-of-range index is dropped rather than guessed into place,
 * and any field that isn't a plain string is dropped rather than
 * coerced. Anthropic returning too many, too few, or malformed items
 * never changes how many medicines come out of this file — that count
 * is fixed entirely by heuristicExtract() before this function is
 * ever called.
 */
function parseFieldUpdates(parsed: unknown, candidateCount: number): Map<number, FieldUpdate> {
  const items = (parsed as { items?: unknown })?.items;
  const updates = new Map<number, FieldUpdate>();
  if (!Array.isArray(items)) return updates;

  for (const raw of items) {
    if (typeof raw !== "object" || raw === null) continue;
    const item = raw as Record<string, unknown>;
    if (!isCandidateIndex(item.index, candidateCount)) continue;

    updates.set(item.index, {
      index: item.index,
      dosage: cleanString(item.dosage),
      strength: cleanString(item.strength),
      duration: cleanString(item.duration),
      frequency: cleanString(item.frequency),
      instructions: cleanString(item.instructions),
    });
  }

  return updates;
}

/** Sends ONLY the candidate lines (never the full OCR block) and asks for structured fields only. */
async function extractFieldsWithAI(
  client: Anthropic,
  model: string,
  candidates: HeuristicCandidate[]
): Promise<Map<number, FieldUpdate>> {
  if (!candidates.length) return new Map();

  const numberedLines = candidates.map((c, i) => `${i}. ${c.originalLine}`).join("\n");

  const response = await client.messages.create({
    model,
    max_tokens: 2000,
    system: FIELD_SYSTEM_PROMPT,
    messages: [
      {
        role: "user",
        content: `CANDIDATE MEDICINE LINES:\n"""\n${numberedLines}\n"""`,
      },
    ],
  });

  const textBlock = response.content.find(
    (block): block is Anthropic.TextBlock => block.type === "text"
  );
  if (!textBlock) return new Map();

  try {
    const parsed = JSON.parse(stripCodeFences(textBlock.text));
    return parseFieldUpdates(parsed, candidates.length);
  } catch {
    return new Map();
  }
}

function normalizeMeta(parsed: unknown): ExtractedPrescriptionMeta {
  const obj = parsed as Record<string, unknown>;
  return {
    doctorName: cleanString(obj?.doctorName),
    clinicName: cleanString(obj?.clinicName),
    diagnosis: cleanString(obj?.diagnosis),
  };
}

/** Best-effort metadata extraction. Never populates or influences the medicines list. */
async function extractMetaWithAI(
  client: Anthropic,
  model: string,
  ocrText: string
): Promise<ExtractedPrescriptionMeta> {
  try {
    const response = await client.messages.create({
      model,
      max_tokens: 300,
      system: META_SYSTEM_PROMPT,
      messages: [
        {
          role: "user",
          content: `OCR TEXT:\n"""\n${ocrText}\n"""`,
        },
      ],
    });

    const textBlock = response.content.find(
      (block): block is Anthropic.TextBlock => block.type === "text"
    );
    if (!textBlock) return {};

    return normalizeMeta(JSON.parse(stripCodeFences(textBlock.text)));
  } catch {
    return {};
  }
}

/** Converts a heuristic candidate straight to the public shape, with no AI involvement at all. */
function candidateToExtractedLine(candidate: HeuristicCandidate): ExtractedMedicineLine {
  return {
    name: candidate.medicineName,
    dosage: candidate.dosage,
    strength: candidate.strength,
    frequency: candidate.frequency,
    duration: candidate.duration,
    instructions: candidate.instructions,
    confidence: candidate.confidence,
  };
}

/**
 * Extracts structured medicine data (and, when clearly present,
 * doctor/clinic/diagnosis metadata) from raw OCR text.
 *
 * PIPELINE (this order is the whole point of this file):
 *
 *   OCR text
 *     -> split into lines
 *     -> heuristicExtract() decides which lines are candidate medicines
 *     -> Anthropic sees ONLY those candidate lines, and ONLY fills in
 *        dosage / strength / frequency / duration / instructions
 *     -> the medicine NAME returned here always comes from the
 *        heuristic candidate (i.e. straight from OCR), never from Anthropic
 *     -> matching against the medicine database happens elsewhere
 *        (src/app/api/medicines/search), where OCR spelling mistakes
 *        get corrected — never here, and never by Anthropic
 *
 * Because the candidate list is fixed before Anthropic is ever called,
 * and Anthropic's response is merged back in by index (any missing,
 * extra, or malformed item is dropped, never invented or reordered),
 * this function cannot return more medicine lines than heuristicExtract
 * found, and can never return a medicine name Anthropic made up.
 *
 * Falls back to the heuristic result alone (no AI call at all) when
 * ANTHROPIC_API_KEY isn't configured, or if the AI call fails for any
 * reason — the app keeps working end-to-end either way, just without
 * AI-filled structured fields.
 *
 * HANDWRITTEN FALLBACK: if `ocrText` is actually a Vision-result
 * envelope (see src/lib/ocr/visionEnvelope.ts) — meaning
 * src/app/api/ocr/extract/route.ts determined Tesseract's output was
 * unreliable and used an AI Vision model on the original photo instead
 * — this function returns that envelope's already-structured lines and
 * meta directly, skipping heuristicExtract() and both Anthropic calls
 * entirely. Those exist specifically to gate what Anthropic is trusted
 * for when working from OCR TEXT; a Vision envelope was never OCR
 * text, and the Vision model already read the medicine names straight
 * from the image, which is precisely the exception documented in
 * src/lib/ai/visionExtraction.ts. Every printed prescription still
 * goes through the exact same heuristic-gated path as always — this
 * check only ever matches the marker the OCR route itself produces,
 * never anything an actual OCR read could contain.
 */
export async function extractMedicinesWithAI(ocrText: string): Promise<{
  lines: ExtractedMedicineLine[];
  usedAI: boolean;
  meta: ExtractedPrescriptionMeta;
}> {
  const visionEnvelope = decodeVisionEnvelope(ocrText);
  if (visionEnvelope) {
    return { lines: visionEnvelope.lines, usedAI: true, meta: visionEnvelope.meta };
  }

  const trimmed = ocrText.trim();
  if (!trimmed) return { lines: [], usedAI: false, meta: {} };

  // The heuristic ALWAYS runs first and ALONE decides medicine identity.
  // Anthropic is never shown a line that didn't pass this gate, and
  // never asked to add to, remove from, or rename this list.
  const candidates = heuristicExtract(trimmed);

  if (!candidates.length) {
    return { lines: [], usedAI: false, meta: {} };
  }

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return { lines: candidates.map(candidateToExtractedLine), usedAI: false, meta: {} };
  }

  try {
    const client = new Anthropic({ apiKey });
    const model = process.env.ANTHROPIC_MODEL || "claude-sonnet-5";

    const [fieldUpdates, meta] = await Promise.all([
      extractFieldsWithAI(client, model, candidates),
      extractMetaWithAI(client, model, trimmed),
    ]);

    // Merge AI-supplied structured fields onto each heuristic candidate
    // by index. The medicine name is always candidate.medicineName —
    // lifted verbatim from OCR — never anything from the AI response.
    const lines: ExtractedMedicineLine[] = candidates.map((candidate, index) => {
      const update = fieldUpdates.get(index);
      return {
        name: candidate.medicineName,
        dosage: update?.dosage ?? candidate.dosage,
        strength: update?.strength ?? candidate.strength,
        frequency: update?.frequency ?? candidate.frequency,
        duration: update?.duration ?? candidate.duration,
        instructions: update?.instructions ?? candidate.instructions,
        confidence: candidate.confidence,
      };
    });

    return { lines, usedAI: true, meta };
  } catch {
    return { lines: candidates.map(candidateToExtractedLine), usedAI: false, meta: {} };
  }
}
