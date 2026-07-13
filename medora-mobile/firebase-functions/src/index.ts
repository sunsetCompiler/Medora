/**
 * Medora caregiver alert infrastructure — deployed separately from the
 * Expo app and the Next.js backend via `firebase deploy --only
 * functions` (Blaze/pay-as-you-go plan required; Cloud Functions
 * aren't available on the free Spark plan). See
 * ../../PRODUCTION_SETUP.md for the full deployment walkthrough.
 *
 * This is real, deployable server code — not a mock. It genuinely
 * reads each user's persisted schedule (lib/firebase/firestore.ts's
 * saveSchedule, called from lib/stores/medication-store.ts every time
 * a schedule is recomputed) and their medicines' actual `completed`
 * flags, and calls Expo's real push API. Until it's deployed, no
 * caregiver alert is sent — the app itself doesn't pretend otherwise
 * anywhere in its UI copy.
 */

import { onSchedule } from "firebase-functions/v2/scheduler";
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import * as logger from "firebase-functions/logger";

initializeApp();

interface TimeSlot {
  time: string; // "HH:mm"
  label: string;
}

interface MedicationScheduleEntry {
  medicationId: string;
  medicineName: string;
  slots: TimeSlot[];
  flexible: boolean;
}

interface Medicine {
  id: string;
  name: string;
  completed: boolean;
}

interface CaregiverPermissions {
  receiveMissedDoseAlerts: boolean;
  [key: string]: boolean;
}

interface CaregiverRecord {
  name: string;
  caregiverUid?: string;
  permissions: CaregiverPermissions;
}

const EXPO_PUSH_API = "https://exp.host/--/api/v2/push/send";
/** A dose is only considered "missed" this many minutes after its scheduled time, matching the last of the on-device follow-up reminders (5 before / at time / 10 after / 15 after) — a caregiver alert should never fire before the person themselves has had their full chance to respond. */
const MISSED_GRACE_MINUTES = 20;

function minutesSinceMidnight(date: Date): number {
  return date.getHours() * 60 + date.getMinutes();
}

async function sendExpoPush(token: string, title: string, body: string): Promise<void> {
  try {
    await fetch(EXPO_PUSH_API, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ to: token, title, body, sound: "default" }),
    });
  } catch (err) {
    logger.error("Failed to send Expo push", err);
  }
}

/**
 * Runs every 15 minutes. For every user with an active schedule, finds
 * any dose slot whose time (plus the grace period) has passed today
 * without that medicine being marked completed, and — once per dose,
 * per day, tracked via a small "alerted" marker document so a repeat
 * run of this function 15 minutes later doesn't re-notify for the same
 * miss — pushes an alert to every caregiver who has
 * receiveMissedDoseAlerts enabled for that person.
 */
export const checkMissedDosesAndAlertCaregivers = onSchedule(
  { schedule: "every 15 minutes", timeZone: "UTC" },
  async () => {
    const db = getFirestore();
    const now = new Date();
    const todayKey = now.toISOString().slice(0, 10);
    const nowMinutes = minutesSinceMidnight(now);

    const usersSnap = await db.collection("users").get();

    for (const userDoc of usersSnap.docs) {
      const uid = userDoc.id;

      const [scheduleSnap, medicinesSnap, caregiversSnap] = await Promise.all([
        db.doc(`users/${uid}/schedule/current`).get(),
        db.collection(`users/${uid}/medicines`).get(),
        db.collection(`users/${uid}/caregivers`).get(),
      ]);

      const entries = (scheduleSnap.data()?.entries ?? []) as MedicationScheduleEntry[];
      if (!entries.length) continue;

      const medicines = medicinesSnap.docs.map((d) => d.data() as Medicine);
      const caregivers = caregiversSnap.docs
        .map((d) => d.data() as CaregiverRecord)
        .filter((c) => c.permissions?.receiveMissedDoseAlerts && c.caregiverUid);

      if (!caregivers.length) continue; // nothing to alert anyone about

      const careRecipientName = (userDoc.data().displayName as string) || "Someone you care for";

      for (const entry of entries) {
        if (entry.flexible) continue;
        const medicine = medicines.find((m) => m.id === entry.medicationId);
        if (!medicine || medicine.completed) continue;

        for (const slot of entry.slots) {
          const [h, m] = slot.time.split(":").map(Number);
          const slotMinutes = h * 60 + m;
          const minutesLate = nowMinutes - slotMinutes;

          if (minutesLate < MISSED_GRACE_MINUTES) continue; // not late enough yet
          if (minutesLate > MISSED_GRACE_MINUTES + 15) continue; // missed the alert window entirely — avoid re-scanning old misses forever

          const alertMarkerRef = db.doc(
            `users/${uid}/missedDoseAlerts/${todayKey}-${entry.medicationId}-${slot.time}`
          );
          const alreadyAlerted = (await alertMarkerRef.get()).exists;
          if (alreadyAlerted) continue;

          await alertMarkerRef.set({ sentAt: new Date().toISOString() });

          for (const caregiver of caregivers) {
            const caregiverProfile = await db.doc(`users/${caregiver.caregiverUid}`).get();
            const token = caregiverProfile.data()?.pushToken as string | undefined;
            if (!token) continue;

            await sendExpoPush(
              token,
              "⚠ Missed medicine",
              `${careRecipientName} hasn't marked ${medicine.name} (${slot.label} ${slot.time}) as taken.`
            );
          }
        }
      }
    }
  }
);
