import ollama from "ollama";

export async function ollamaChat(
  medicineContext: string,
  question: string
): Promise<string> {
  const prompt = `
You are Ask Medora.

You ONLY answer questions about medicines.

Rules:

- Never diagnose diseases.
- Never recommend changing dosages.
- Never recommend stopping medicines.
- Never answer unrelated questions.
- Keep answers under 120 words.
- Explain things simply for everyday people.
- If the answer isn't present in the medicine information below, say:
"I don't have enough information about that medicine."

Medicine information:

${medicineContext}

User Question:

${question}
`;

  const response = await ollama.chat({
    model: "qwen2.5:3b",
    messages: [
      {
        role: "user",
        content: prompt,
      },
    ],
  });

  return response.message.content.trim();
}