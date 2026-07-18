import { apiClient, toApiError } from "./client";

export interface AssistantChatMessage {
  role: "user" | "assistant";
  content: string;
}

/**
 * Everything the app currently knows about the person's medicines,
 * assembled from state already loaded on-device (useMedicationStore,
 * usePrescriptionHistoryStore) — never an extra fetch just for this.
 * Sent with every message since the backend keeps no server-side
 * conversation state; see medora-backend's
 * src/app/api/assistant/chat/route.ts for exactly how this is used.
 */
export interface AssistantContext {
  medicines?: Array<{
    name: string;
    dosage?: string;
    frequency?: string;
    duration?: string;
    instructions?: string;
  }>;
  schedule?: Array<{
    medicineName: string;
    slots?: Array<{ time: string; label: string }>;
    explanation?: string;
    flexible?: boolean;
  }>;
  interactions?: Array<{
    medicineNames: string[];
    explanation: string;
    resolution?: string;
  }>;
  safetySummary?: string;
  recentPrescriptions?: Array<{
    diagnosis?: string;
    doctorName?: string;
    medicineNames: string[];
  }>;
  /** Set only when a family member/caregiver is asking about a linked patient rather than themselves — the patient's display name, so the reply can refer to them by name instead of "you". */
  subjectName?: string;
  /** Plain-language guidance for that same case: whose data this is, and which categories weren't shared (so the model says "I don't have access to that" instead of guessing or staying silent). */
  subjectNote?: string;
}

/** Sends the full message history (so the model has conversational context) plus the person's current medicine context, and returns the assistant's reply. */
export async function sendAssistantMessage(
  messages: AssistantChatMessage[],
  context: AssistantContext
): Promise<string> {
  try {
    const { data } = await apiClient.post<{ reply: string }>("/api/assistant/chat", {
      messages,
      context,
    });
    return data.reply;
  } catch (error) {
    throw toApiError(error);
  }
}
