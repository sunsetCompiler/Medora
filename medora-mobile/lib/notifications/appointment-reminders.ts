import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import type { Appointment } from "@/lib/firebase/firestore";

const CHANNEL_ID = "medication-reminders";
/** Notification category with a "Join Appointment" action button, registered once and reused by every online-appointment reminder that has a meeting link. */
const JOIN_CATEGORY_ID = "medora-appointment-join";

function parseAppointmentDateTime(appointment: Appointment): Date {
  const [y, mo, d] = appointment.date.split("-").map(Number);
  const [h, mi] = appointment.time.split(":").map(Number);
  return new Date(y, mo - 1, d, h, mi, 0, 0);
}

/** Deterministic per-appointment, per-offset notification id so re-scheduling an appointment cleanly replaces its own previous reminders rather than accumulating duplicates. */
function reminderId(appointmentId: string, label: string): string {
  return `medora-appt-${appointmentId}-${label}`;
}

/**
 * Registers the "Join Appointment" notification action once. Safe to
 * call repeatedly (Android/iOS both just overwrite the category
 * definition). The actual tap handling lives in
 * attachAppointmentResponseHandler() below.
 */
export async function registerAppointmentNotificationCategories(): Promise<void> {
  await Notifications.setNotificationCategoryAsync(JOIN_CATEGORY_ID, [
    { identifier: "join", buttonTitle: "Join Appointment", options: { opensAppToForeground: true } },
  ]);
}

interface ReminderSpec {
  label: string;
  /** Minutes before the appointment time this reminder should fire. */
  minutesBefore: number;
  title: string;
  body: string;
  /** Only online reminders with a link get the Join action. */
  withJoinAction?: boolean;
}

function buildReminderSpecs(appointment: Appointment): ReminderSpec[] {
  const doctor = `Dr. ${appointment.doctorName}`;
  const specs: ReminderSpec[] = [
    {
      label: "1day",
      minutesBefore: 24 * 60,
      title: "Appointment tomorrow",
      body: `You have an appointment with ${doctor} tomorrow at ${appointment.time}.`,
    },
  ];

  if (appointment.type === "in-person") {
    specs.push(
      {
        label: "2hours",
        minutesBefore: 120,
        title: "Appointment in 2 hours",
        body: `Your appointment with ${doctor} is in 2 hours.`,
      },
      {
        label: "leave-now",
        // Timed using the person's own reported travel time, never a distance estimate.
        minutesBefore: appointment.travelMinutes ?? 30,
        title: "Time to leave",
        body: "It's time to leave for your appointment.",
      },
      {
        label: "now",
        minutesBefore: 0,
        title: "Appointment now",
        body: `Your appointment with ${doctor} is now.`,
      }
    );
  } else {
    specs.push(
      {
        label: "30min",
        minutesBefore: 30,
        title: "Appointment in 30 minutes",
        body: `Your online appointment with ${doctor} starts in 30 minutes.`,
        withJoinAction: true,
      },
      {
        label: "5min",
        minutesBefore: 5,
        title: "Appointment in 5 minutes",
        body: `Your online appointment with ${doctor} starts in 5 minutes.`,
        withJoinAction: true,
      }
    );
  }

  if (appointment.bringMedicines) {
    specs.push({
      label: "bring-medicines",
      minutesBefore: 30,
      title: "Don't forget your medicines",
      body: "Don't forget to bring today's medicines.",
    });
  }

  return specs;
}

const ALL_LABELS = ["1day", "2hours", "leave-now", "now", "30min", "5min", "bring-medicines"];

async function cancelAppointmentReminders(appointmentId: string): Promise<void> {
  await Promise.all(
    ALL_LABELS.map((label) =>
      Notifications.cancelScheduledNotificationAsync(reminderId(appointmentId, label)).catch(() => {})
    )
  );
}

/**
 * Schedules every applicable reminder for one appointment (the exact
 * set depends on in-person vs online, plus the optional "bring
 * medicines" reminder), replacing any previously-scheduled ones for
 * it. Any offset that's already in the past (e.g. adding a same-day
 * appointment skips "1 day before") is simply skipped rather than
 * firing immediately — consistent with how medicine reminders never
 * fire for a time that's already passed (lib/notifications/schedule-reminders.ts).
 */
export async function scheduleAppointmentReminders(appointment: Appointment): Promise<void> {
  await cancelAppointmentReminders(appointment.id);
  if (appointment.status !== "upcoming") return;

  const appointmentTime = parseAppointmentDateTime(appointment);
  const hasJoinLink = appointment.type === "online" && Boolean(appointment.meetingLink?.trim());

  for (const spec of buildReminderSpecs(appointment)) {
    const fireAt = new Date(appointmentTime.getTime() - spec.minutesBefore * 60_000);
    if (fireAt.getTime() <= Date.now()) continue;

    const useJoinAction = spec.withJoinAction && hasJoinLink;

    await Notifications.scheduleNotificationAsync({
      identifier: reminderId(appointment.id, spec.label),
      content: {
        title: spec.title,
        body: useJoinAction ? `${spec.body} Tap to join.` : spec.body,
        data: {
          appointmentId: appointment.id,
          meetingLink: useJoinAction ? appointment.meetingLink : undefined,
        },
        categoryIdentifier: useJoinAction ? JOIN_CATEGORY_ID : undefined,
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: fireAt,
        channelId: CHANNEL_ID,
      },
    });
  }
}

/** Cancels an appointment's reminders — call when the appointment is deleted or cancelled. */
export async function removeAppointmentReminders(appointmentId: string): Promise<void> {
  await cancelAppointmentReminders(appointmentId);
}

/**
 * Wires up tapping "Join Appointment" (or the notification body, for
 * online appointments with a link) to actually open the meeting link.
 * Separate from attachNotificationResponseHandler in schedule-
 * reminders.ts (which handles medicine reminders via medicineId) —
 * both handlers are attached from the root layout; this one only acts
 * when the response payload has a meetingLink, so the two never
 * conflict.
 */
export function attachAppointmentResponseHandler(onOpenLink: (url: string) => void): () => void {
  const subscription = Notifications.addNotificationResponseReceivedListener((response) => {
    const data = response.notification.request.content.data as
      | { meetingLink?: string }
      | undefined;
    if (data?.meetingLink) {
      onOpenLink(data.meetingLink);
    }
  });
  return () => subscription.remove();
}
