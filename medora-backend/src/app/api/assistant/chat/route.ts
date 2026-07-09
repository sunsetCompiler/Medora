import { NextRequest, NextResponse } from "next/server";
import { ollamaChat } from "@/lib/assistant/ollama";
import { searchMedicine } from "@/lib/assistant/searchMedicine";

export const runtime = "nodejs";
export const maxDuration = 30;

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();

    const messages = body.messages ?? [];

    if (!messages.length) {
      return NextResponse.json(
        { error: "No messages provided." },
        { status: 400 }
      );
    }

    const lastMessage = messages[messages.length - 1]?.content ?? "";

    // Try to identify a medicine in the user's question
    const medicine = searchMedicine(lastMessage);

    let systemPrompt = `
You are Ask Medora.

You ONLY answer questions about medicines.

Your job is to explain medicines in simple language for ordinary people.

Keep answers under 120 words.

Never diagnose.

Never recommend starting or stopping medication.

Never replace a doctor.

If the question is unrelated to medicines,
reply:

"I'm designed only to answer questions about medicines inside Medora."
`;

    if (medicine) {
      systemPrompt += `

Medicine Information

Name: ${medicine.name}

Generic Name: ${medicine.genericName}

Uses:
${medicine.uses}

Common Side Effects:
${medicine.sideEffects}

Warnings:
${medicine.warnings}
`;
    }

    const reply = await ollamaChat(systemPrompt, lastMessage);

    return NextResponse.json({
      reply,
    });

  } catch (err) {
    console.error(err);

    return NextResponse.json(
      {
        error: "Assistant unavailable."
      },
      {
        status: 500
      }
    );
  }
}