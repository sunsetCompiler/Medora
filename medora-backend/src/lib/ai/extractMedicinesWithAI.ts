import "server-only";

import Anthropic from "@anthropic-ai/sdk";
import { heuristicExtract } from "./heuristicExtraction";
import type { ExtractedMedicineLine, ExtractedPrescriptionMeta } from "./types";

const SYSTEM_PROMPT = `You read messy OCR output from printed medical prescriptions and extract structured JSON.

Accuracy matters far more than completeness. Only extract lines that are ACTUAL MEDICINES. A prescription with 5 medicines must never produce more than 5 entries — do not turn headings, advice, vitals, or follow-up notes into fake medicines.

Explicitly ignore and never turn into a medicine entry:
- Doctor name, clinic/hospital name, patient details, date, age, sex
- Diagnosis notes, vitals (BP, pulse, temperature, weight)
- General advice not tied to a specific medicine ("drink plenty of fluids", "avoid oily food", "take rest", "complete the course")
- Follow-up/review instructions ("review after 5 days", "come again next week")
- Investigation/test orders (blood test, X-ray, scan)
- Page headers, letterhead text, signatures

If you are not confident a line names an actual medicine, leave it out rather than guessing.

The OCR text will contain mistakes. Common OCR misreads for medicine names include:
- Crocm -> Crocin
- Aumentin -> Augmentin
- Levothroxne -> Levothyroxine
Use your knowledge of real medicine names to correct obvious OCR errors like these when you are confident, but do not invent a medicine that isn't plausibly present in the text.

Respond with ONLY a JSON object (no prose, no markdown fences):
{
  "medicines": [
    {
      "name": string,            // your best-corrected medicine name guess
      "dosage": string | null,   // e.g. "1 tablet", "5ml"
      "strength": string | null, // e.g. "650mg"
      "frequency": string | null,// e.g. "twice daily", "1-0-1"
      "duration": string | null, // e.g. "5 days"
      "instructions": string | null, // e.g. "after food"
      "confidence": number       // 0 to 1, how confident you are this line is a real, correctly-identified medicine
    }
  ],
  "doctorName": string | null,   // only if a doctor's name is clearly printed on the prescription
  "clinicName": string | null,   // only if a clinic/hospital name is clearly printed
  "diagnosis": string | null     // only if a diagnosis is explicitly written; do not guess one
}

If no medicines are found, "medicines" should be an empty array. Leave doctorName/clinicName/diagnosis null rather than guessing when they aren't clearly present in the text.`;

function stripCodeFences(text: string): string {
  const trimmed = text.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/);
  return fenced ? fenced[1] : trimmed;
}

function isValidLine(value: unknown): value is ExtractedMedicineLine {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as { name?: unknown }).name === "string" &&
    (value as { name: string }).name.trim().length > 0
  );
}

function normalizeAIResult(parsed: unknown): ExtractedMedicineLine[] {
  const medicines = (parsed as { medicines?: unknown })?.medicines;
  if (!Array.isArray(medicines)) return [];

  return medicines.filter(isValidLine).map((line) => ({
    name: line.name.trim(),
    dosage: line.dosage ?? undefined,
    strength: line.strength ?? undefined,
    frequency: line.frequency ?? undefined,
    duration: line.duration ?? undefined,
    instructions: line.instructions ?? undefined,
    confidence:
      typeof line.confidence === "number"
        ? Math.min(1, Math.max(0, line.confidence))
        : 0.7,
  }));
}

function normalizeMeta(parsed: unknown): ExtractedPrescriptionMeta {
  const obj = parsed as Record<string, unknown>;
  return {
    doctorName: typeof obj?.doctorName === "string" ? obj.doctorName : undefined,
    clinicName: typeof obj?.clinicName === "string" ? obj.clinicName : undefined,
    diagnosis: typeof obj?.diagnosis === "string" ? obj.diagnosis : undefined,
  };
}

/**
 * Extracts structured medicine data (and, when clearly present,
 * doctor/clinic/diagnosis metadata) from raw OCR text.
 *
 * Falls back to a local heuristic parser when ANTHROPIC_API_KEY isn't
 * configured, so the upload flow still works end-to-end in local dev
 * without any external calls. Set ANTHROPIC_API_KEY in .env.local to
 * get real AI-tolerant extraction (see .env.local.example). The
 * heuristic fallback never attempts doctor/clinic/diagnosis extraction
 * — that's unreliable with regex, so those fields are simply omitted.
 */
export async function extractMedicinesWithAI(ocrText: string): Promise<{
  lines: ExtractedMedicineLine[];
  usedAI: boolean;
  meta: ExtractedPrescriptionMeta;
}> {
  const trimmed = ocrText.trim();
  if (!trimmed) return { lines: [], usedAI: false, meta: {} };

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return { lines: heuristicExtract(trimmed), usedAI: false, meta: {} };
  }

  try {
    const client = new Anthropic({ apiKey });

    const response = await client.messages.create({
      model: process.env.ANTHROPIC_MODEL || "claude-sonnet-5",
      max_tokens: 2000,
      system: SYSTEM_PROMPT,
      messages: [
        {
          role: "user",
          content: `OCR TEXT:\n"""\n${trimmed}\n"""`,
        },
      ],
    });

    const textBlock = response.content.find(
      (block): block is Anthropic.TextBlock => block.type === "text"
    );

    if (!textBlock) {
      return { lines: heuristicExtract(trimmed), usedAI: false, meta: {} };
    }

    const parsed = JSON.parse(stripCodeFences(textBlock.text));
    const lines = normalizeAIResult(parsed);
    const meta = normalizeMeta(parsed);

    if (!lines.length) {
      // AI legitimately found nothing, or returned something we
      // couldn't parse into any lines — try the heuristic as a safety
      // net rather than showing the user an empty result.
      return { lines: heuristicExtract(trimmed), usedAI: true, meta };
    }

    return { lines, usedAI: true, meta };
  } catch {
    return { lines: heuristicExtract(trimmed), usedAI: false, meta: {} };
  }
}
