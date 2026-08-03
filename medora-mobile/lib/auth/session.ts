import { signOutUser } from "@/lib/firebase/auth";
import { cancelAllReminders } from "@/lib/notifications/schedule-reminders";
import { useAuthStore } from "@/lib/stores/auth-store";
import { useMedicationStore } from "@/lib/stores/medication-store";
import { usePrescriptionHistoryStore } from "@/lib/stores/prescription-history-store";
import { useAppointmentStore } from "@/lib/stores/appointment-store";
import { useCaregiverStore } from "@/lib/stores/caregiver-store";
import { useWellnessStore } from "@/lib/stores/wellness-store";
import { useAssistantStore } from "@/lib/stores/assistant-store";
import { useUploadDraftStore } from "@/lib/stores/upload-draft-store";
import { useSelectedPatientStore } from "@/lib/stores/selected-patient-store";

/**
 * Signs out and wipes every piece of this account's in-memory AND
 * on-disk state — medicines, schedule, appointments, wellness,
 * prescription history, caregiver/family relationships, chatbot
 * conversation history (AsyncStorage-persisted!), any in-progress
 * upload draft, which patient a family member/caregiver had selected,
 * AND every locally-scheduled reminder notification. This is what
 * makes "log out of Patient A, log into Caregiver B" safe on a single
 * device (Part 21): none of these stores is scoped by uid internally,
 * so anything left behind after sign-out would otherwise still be
 * sitting in memory or AsyncStorage the instant the next account
 * finishes logging in and the relevant screen mounts. The
 * notification cancellation matters just as much for the SAME reason
 * on a shared/family device — without it, Patient A's medication
 * reminders (medicine names, dose times) keep firing on the device
 * after they've signed out, potentially in front of whoever signs in
 * next. Deliberately does NOT touch device-level preferences
 * (accessibility mode, display size) or the one-time "has this device
 * completed the pre-login walkthrough" flags — those aren't
 * account-specific and clearing them would just make the next login
 * repeat marketing screens for no security benefit.
 */
export async function signOutAndClearSession(): Promise<void> {
  await signOutUser();

  useMedicationStore.getState().clear();
  usePrescriptionHistoryStore.getState().clear();
  useAppointmentStore.getState().clear();
  useCaregiverStore.getState().clear();
  useWellnessStore.getState().clear();
  useUploadDraftStore.getState().reset();
  useSelectedPatientStore.getState().clear();
  await useAssistantStore.getState().clearConversation();
  useAuthStore.getState().reset();

  // Best-effort — a native-module hiccup cancelling notifications must
  // never block sign-out itself from completing.
  await cancelAllReminders().catch(() => {});
}
