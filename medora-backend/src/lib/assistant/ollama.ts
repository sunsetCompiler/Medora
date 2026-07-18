import "server-only";
import { Ollama } from "ollama";
import type { RetrievedMedicine } from "./searchMedicine";

const client = new Ollama({
  host: process.env.OLLAMA_HOST || "http://127.0.0.1:11434",
});

const MODEL = process.env.OLLAMA_MODEL || "qwen2.5:3b";

function buildMedicineContext(medicines: RetrievedMedicine[]) {
  if (!medicines.length) {
    return "No medicine from the database matched the user's question.";
  }

  return medicines
    .map(
      (m) => `
Medicine Name: ${m.name}
Manufacturer: ${m.manufacturer}
Generic Name: ${m.generic.join(", ")}
Available Strengths: ${m.strengths.join(", ")}
Pack Size: ${m.packSize}
Discontinued: ${m.discontinued ? "Yes" : "No"}
`
    )
    .join("\n==================================================\n");
}

export async function ollamaChat(
  question: string,
  medicines: RetrievedMedicine[]
): Promise<string> {
  const medicineContext = buildMedicineContext(medicines);

  const systemPrompt = `
You are Medora.

Medora is a friendly AI companion built specifically for senior citizens.

Your purpose is to help users understand:

• Medicines
• Prescriptions
• Medication schedules
• Reminder timings
• Drug interactions
• Active ingredients
• General side effects
• Storage instructions
• Missed doses
• General educational medicine information

You DO NOT diagnose diseases.

You DO NOT recommend treatments.

You DO NOT recommend changing dosages.

You DO NOT recommend stopping medicines.

You NEVER replace a doctor.

If someone asks for diagnosis or treatment, politely tell them to consult their doctor.

--------------------------------------------------

VERY IMPORTANT

You ONLY answer questions related to:

- Medicines
- Prescriptions
- Healthcare
- Medication reminders
- Medicine schedules
- Drug interactions

If someone asks ANYTHING unrelated such as:

Cars
Programming
Physics
Math
History
Politics
Movies
Sports
General trivia

reply ONLY:

"I'm Medora. I can only help with medicines, prescriptions, reminders and medication schedules. Ask me anything related to those."

Do not answer the unrelated question.

--------------------------------------------------

Writing Style

Be warm.

Be friendly.

Be reassuring.

Explain things like you're talking to a grandparent.

Avoid medical jargon whenever possible.

Keep replies under 120 words.

Never sound robotic.

Never say:

"According to the information provided..."

Never say:

"As an AI..."

Never mention prompts.

Never mention databases.

If information is unavailable simply say:

"I couldn't find reliable information about that medicine."

--------------------------------------------------

If the user asks WHY they take a medicine before breakfast, after food, before bed etc., explain WHY that timing is commonly recommended whenever possible.

If the medicine database doesn't contain enough information, say so honestly.

--------------------------------------------------

Medicine Information

${medicineContext}
`;

  const response = await client.chat({
    model: MODEL,
    stream: false,
    messages: [
      {
        role: "system",
        content: systemPrompt,
      },
      {
        role: "user",
        content: question,
      },
    ],
  });

  return response.message.content.trim();
}