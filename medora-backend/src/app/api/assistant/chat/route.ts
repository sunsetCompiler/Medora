import { NextRequest, NextResponse } from "next/server";
import { retrieveRelevantMedicines } from "@/lib/assistant/searchMedicine";
import { ollamaChat } from "@/lib/assistant/ollama";

export const runtime = "nodejs";
export const maxDuration = 30;

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

interface AssistantContext {
  medicines?: {
    name: string;
    dosage?: string;
    frequency?: string;
    duration?: string;
    instructions?: string;
  }[];

  schedule?: {
    medicineName: string;
    explanation?: string;
    flexible?: boolean;
    slots?: {
      label: string;
      time: string;
    }[];
  }[];

  interactions?: {
    medicineNames: string[];
    explanation: string;
    resolution?: string;
  }[];

  safetySummary?: string;

  recentPrescriptions?: {
    diagnosis?: string;
    doctorName?: string;
    medicineNames: string[];
  }[];

  /** Set only when a family member/caregiver is asking about a linked patient rather than themselves. */
  subjectName?: string;
  /** Whose data this is, and which categories weren't shared with the asker — see medora-mobile's buildAssistantContext.ts. */
  subjectNote?: string;
}

function buildContext(context?: AssistantContext): string {
  if (!context) {
    return "No current medicines are available.";
  }

  const parts: string[] = [];

  if (context.subjectNote) {
    parts.push(`Context Note:\n${context.subjectNote}`);
  }

  if (context.medicines?.length) {
    parts.push(
      "Current Medicines:\n" +
        context.medicines
          .map(
            (m) =>
              `• ${m.name}${
                m.dosage ? ` (${m.dosage})` : ""
              }${m.instructions ? ` — ${m.instructions}` : ""}`
          )
          .join("\n")
    );
  }

  if (context.schedule?.length) {
    parts.push(
      "Medicine Schedule:\n" +
        context.schedule
          .map((s) => {
            const times =
              s.slots?.map((x) => `${x.label} ${x.time}`).join(", ") ??
              "No timing";

            return `• ${s.medicineName}: ${times}${
              s.explanation ? ` (${s.explanation})` : ""
            }`;
          })
          .join("\n")
    );
  }

  if (context.interactions?.length) {
    parts.push(
      "Interaction Warnings:\n" +
        context.interactions
          .map(
            (i) =>
              `• ${i.medicineNames.join(
                " + "
              )}: ${i.explanation}${
                i.resolution ? ` (${i.resolution})` : ""
              }`
          )
          .join("\n")
    );
  }

  if (context.safetySummary) {
    parts.push(`Safety Summary:\n${context.safetySummary}`);
  }

  if (context.recentPrescriptions?.length) {
    parts.push(
      "Recent Prescriptions:\n" +
        context.recentPrescriptions
          .map(
            (p) =>
              `• ${p.medicineNames.join(", ")}${
                p.diagnosis ? ` (${p.diagnosis})` : ""
              }`
          )
          .join("\n")
    );
  }

  return parts.length
    ? parts.join("\n\n")
    : "No current medicines are available.";
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();

    const messages = body.messages as ChatMessage[];
    const context = body.context as AssistantContext | undefined;

    if (!messages || messages.length === 0) {
      return NextResponse.json(
        {
          error: "No messages provided.",
        },
        {
          status: 400,
        }
      );
    }

    const question = messages[messages.length - 1].content;

    const medicines = await retrieveRelevantMedicines(question);

    const combinedQuestion = `
CURRENT USER CONTEXT

${buildContext(context)}

--------------------------------------------------

USER QUESTION

${question}
`;

    const reply = await ollamaChat(combinedQuestion, medicines);

    return NextResponse.json({
      reply,
    });
  } catch (err) {
    // Logged in full server-side (visible in Netlify/Vercel function
    // logs or your local `next dev` terminal) — the client only ever
    // gets the generic message below, never these details, but a
    // developer diagnosing "Ask Medora is broken" should never have to
    // guess whether this was a missing API key, a network failure
    // reaching the LLM provider, or something else entirely.
    const message = err instanceof Error ? err.message : String(err);
    console.error("[medora] /api/assistant/chat failed:", message);
    if (err instanceof Error && err.stack) console.error(err.stack);

    return NextResponse.json(
      {
        error: "Internal server error.",
      },
      {
        status: 500,
      }
    );
  }
}