import { create } from "zustand";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Crypto from "expo-crypto";
import { sendAssistantMessage, type AssistantContext } from "@/lib/api/assistant";

export interface AssistantMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: number;
  /** Set on an assistant message that failed to send, so the bubble can offer a retry instead of showing a broken reply. */
  failed?: boolean;
}

const STORAGE_KEY = "medora-assistant-history";
// Keeps the persisted (and in-memory) history from growing without
// bound over a long-lived conversation — old messages are dropped from
// storage first, never silently truncated from what's shown mid-scroll.
const MAX_STORED_MESSAGES = 50;

const FAILURE_MESSAGE =
  "I'm having trouble responding right now. Please check your connection and try again.";

interface AssistantState {
  messages: AssistantMessage[];
  isSending: boolean;
  isHydrated: boolean;
  /** Set by "Learn More" buttons elsewhere in the app; the Ask Medora screen sends this automatically the moment it's focused, then clears it. */
  pendingFirstMessage: string | null;

  hydrate: () => Promise<void>;
  setPendingFirstMessage: (text: string) => void;
  clearPendingFirstMessage: () => void;
  sendMessage: (text: string, context: AssistantContext) => Promise<void>;
  regenerateLastResponse: (context: AssistantContext) => Promise<void>;
  /** Appends a user message and a locally-generated assistant reply WITHOUT calling the backend — used for the chatbot's patient-selection clarifying questions (Part 17/18: "ask a concise clarification question" / "ask them to select a patient" rather than guessing), which don't need or want an LLM round trip. */
  addLocalExchange: (userText: string, assistantText: string) => void;
  clearConversation: () => Promise<void>;
}

function persist(messages: AssistantMessage[]) {
  const trimmed = messages.slice(-MAX_STORED_MESSAGES);
  AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed)).catch(() => {});
}

function toApiMessages(messages: AssistantMessage[]): { role: "user" | "assistant"; content: string }[] {
  return messages.filter((m) => !m.failed).map((m) => ({ role: m.role, content: m.content }));
}

export const useAssistantStore = create<AssistantState>((set, get) => ({
  messages: [],
  isSending: false,
  isHydrated: false,
  pendingFirstMessage: null,

  async hydrate() {
    try {
      const stored = await AsyncStorage.getItem(STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored) as AssistantMessage[];
        if (Array.isArray(parsed)) set({ messages: parsed });
      }
    } catch {
      // Starting with an empty conversation is a fine fallback.
    } finally {
      set({ isHydrated: true });
    }
  },

  setPendingFirstMessage(text) {
    set({ pendingFirstMessage: text });
  },

  clearPendingFirstMessage() {
    set({ pendingFirstMessage: null });
  },

  async sendMessage(text, context) {
    const trimmed = text.trim();
    if (!trimmed || get().isSending) return;

    const userMessage: AssistantMessage = {
      id: Crypto.randomUUID(),
      role: "user",
      content: trimmed,
      createdAt: Date.now(),
    };

    const historyForRequest = [...get().messages, userMessage];
    set({ messages: historyForRequest, isSending: true });
    persist(historyForRequest);

    try {
      const reply = await sendAssistantMessage(toApiMessages(historyForRequest), context);
      const assistantMessage: AssistantMessage = {
        id: Crypto.randomUUID(),
        role: "assistant",
        content: reply,
        createdAt: Date.now(),
      };
      const next = [...get().messages, assistantMessage];
      set({ messages: next, isSending: false });
      persist(next);
    } catch (err) {
      // The user only ever sees FAILURE_MESSAGE below — this is purely
      // for a developer looking at Metro/device logs to see the real
      // cause (e.g. the backend's actual HTTP status/error) instead of
      // having to guess why every message fails identically.
      console.error("[medora] Ask Medora request failed:", err instanceof Error ? err.message : err);

      const failureMessage: AssistantMessage = {
        id: Crypto.randomUUID(),
        role: "assistant",
        content: FAILURE_MESSAGE,
        createdAt: Date.now(),
        failed: true,
      };
      const next = [...get().messages, failureMessage];
      set({ messages: next, isSending: false });
      persist(next);
    }
  },

  async regenerateLastResponse(context) {
    if (get().isSending) return;

    const current = get().messages;
    // Drop the most recent assistant reply (successful or failed) and
    // re-ask using everything up to and including the last user
    // message — regenerating shouldn't duplicate the user's question.
    let cutIndex = current.length;
    while (cutIndex > 0 && current[cutIndex - 1].role === "assistant") cutIndex--;
    const withoutLastReply = current.slice(0, cutIndex);

    const lastUserMessage = [...withoutLastReply].reverse().find((m) => m.role === "user");
    if (!lastUserMessage) return;

    set({ messages: withoutLastReply, isSending: true });
    persist(withoutLastReply);

    try {
      const reply = await sendAssistantMessage(toApiMessages(withoutLastReply), context);
      const assistantMessage: AssistantMessage = {
        id: Crypto.randomUUID(),
        role: "assistant",
        content: reply,
        createdAt: Date.now(),
      };
      const next = [...get().messages, assistantMessage];
      set({ messages: next, isSending: false });
      persist(next);
    } catch (err) {
      // The user only ever sees FAILURE_MESSAGE below — this is purely
      // for a developer looking at Metro/device logs to see the real
      // cause (e.g. the backend's actual HTTP status/error) instead of
      // having to guess why every message fails identically.
      console.error("[medora] Ask Medora request failed:", err instanceof Error ? err.message : err);

      const failureMessage: AssistantMessage = {
        id: Crypto.randomUUID(),
        role: "assistant",
        content: FAILURE_MESSAGE,
        createdAt: Date.now(),
        failed: true,
      };
      const next = [...get().messages, failureMessage];
      set({ messages: next, isSending: false });
      persist(next);
    }
  },

  addLocalExchange(userText, assistantText) {
    const userMessage: AssistantMessage = {
      id: Crypto.randomUUID(),
      role: "user",
      content: userText,
      createdAt: Date.now(),
    };
    const assistantMessage: AssistantMessage = {
      id: Crypto.randomUUID(),
      role: "assistant",
      content: assistantText,
      createdAt: Date.now(),
    };
    const next = [...get().messages, userMessage, assistantMessage];
    set({ messages: next });
    persist(next);
  },

  async clearConversation() {
    set({ messages: [] });
    await AsyncStorage.removeItem(STORAGE_KEY).catch(() => {});
  },
}));
