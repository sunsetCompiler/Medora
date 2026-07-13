import { router } from "expo-router";
import { useAssistantStore } from "@/lib/stores/assistant-store";

/**
 * Used by every "Learn More" button on a medicine card throughout the
 * app (Dashboard, Medicine Details, History detail). Queues the
 * question as a pending first message and navigates to the Ask Medora
 * tab, which sends it automatically the moment it gains focus — see
 * app/(tabs)/ask-medora.tsx.
 */
export function askMedoraAboutMedicine(medicineName: string) {
  useAssistantStore.getState().setPendingFirstMessage(`Tell me about ${medicineName}.`);
  router.push("/(tabs)/ask-medora");
}
