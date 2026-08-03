import { NextRequest, NextResponse } from "next/server";
import { retrieveRelevantMedicines } from "@/lib/assistant/searchMedicine";
import { ollamaChat } from "@/lib/assistant/ollama";
import { verifyRequest, UnauthorizedError } from "@/lib/auth/verifyRequest";
import { checkRateLimit } from "@/lib/rateLimit";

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

// This hits a real, metered LLM call (Anthropic in production) per
// request — an unauthenticated caller could otherwise run up real
// cost with no signed-in Medora account at all. Bounds below (message
// count/length) guard against a single authenticated-but-malicious
// caller sending an absurdly large prompt.
const MAX_MESSAGES = 40;
const MAX_MESSAGE_LENGTH = 4000;
// A real conversational back-and-forth easily sends more messages than the
// OCR/extraction routes see requests — this limit is generous enough for
// normal chat use while still bounding a scripted flood.
const RATE_LIMIT_MAX = 20;
const RATE_LIMIT_WINDOW_MS = 5 * 60 * 1000;

export async function POST(req: NextRequest) {
  let uid: string;
  try {
    ({ uid } = await verifyRequest(req));
  } catch (err) {
    if (err instanceof UnauthorizedError) return NextResponse.json({ error: err.message }, { status: 401 });
    throw err;
  }

  const rateLimit = await checkRateLimit(uid, "assistant-chat", RATE_LIMIT_MAX, RATE_LIMIT_WINDOW_MS);
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: "Too many messages in a short time. Please wait a moment and try again." },
      { status: 429, headers: { "Retry-After": String(rateLimit.retryAfterSeconds) } }
    );
  }

  try {
    const body = await req.json().catch(() => null);

    const messages = body?.messages as ChatMessage[] | undefined;
    const context = body?.context as AssistantContext | undefined;

    if (!Array.isArray(messages) || messages.length === 0) {
      return NextResponse.json(
        {
          error: "No messages provided.",
        },
        {
          status: 400,
        }
      );
    }

    if (messages.length > MAX_MESSAGES || messages.some((m) => typeof m.content !== "string" || m.content.length > MAX_MESSAGE_LENGTH)) {
      return NextResponse.json({ error: "That message is too long or there's too much conversation history." }, { status: 400 });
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