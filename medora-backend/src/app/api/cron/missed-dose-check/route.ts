import { NextRequest, NextResponse } from "next/server";
import { getAdminFirestore } from "@/lib/firebaseAdmin";
import { sendExpoPush } from "@/lib/push/expoPush";

// firebase-admin needs the Node.js runtime, not Edge. Also opts this
// out of any static/ISR caching — a scheduled scan must run fresh
// every single call, never serve a cached response.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/cron/missed-dose-check?secret=<CRON_SECRET>
 * (also accepts the secret via an `x-cron-secret` header)
 *
 * Replaces the Firebase Cloud Function `checkMissedDosesAndAlertCaregivers`
 * (an `onSchedule` trigger running every 15 minutes — Cloud Functions
 * schedulers require the Blaze billing plan, which this project must
 * not use). The scanning logic itself is unchanged: for every user
 * with an active schedule, find dose slots overdue by more than the
 * grace period and not yet marked complete, and push every linked
 * caregiver/family member who has `receiveMissedDoseAlerts` enabled.
 *
 * IMPORTANT — this route contains real, working logic, but nothing
 * calls it on a schedule by itself. A Next.js route handler only runs
 * when something sends it an HTTP request; there is no free,
 * always-on scheduler built into Firebase Spark or a typical Next.js
 * host. You must point some external, genuinely free scheduler at
 * this URL every ~15 minutes — e.g. a GitHub Actions scheduled
 * workflow (see .github/workflows/missed-dose-cron.yml) or a free
 * tier of cron-job.org. Until one is configured, this endpoint is
 * real and callable, but nothing is currently calling it — see the
 * migration report for this stated plainly as a limitation, not
 * papered over.
 *
 * Protected by a shared secret (CRON_SECRET) rather than a user
 * token, since no end user is involved — anyone who can reach this
 * URL AND knows that secret can trigger a scan; without the secret,
 * every request is refused.
 */
export async function GET(request: NextRequest) {
  const configuredSecret = process.env.CRON_SECRET;
  if (!configuredSecret) {
    return NextResponse.json(
      { error: "CRON_SECRET is not configured on the server — refusing to run an unprotected scan." },
      { status: 503 }
    );
  }

  const providedSecret = request.headers.get("x-cron-secret") ?? request.nextUrl.searchParams.get("secret");
  if (providedSecret !== configuredSecret) {
    return NextResponse.json({ error: "Invalid or missing cron secret." }, { status: 401 });
  }

  const db = getAdminFirestore();
  const now = new Date();
  const todayKey = now.toISOString().slice(0, 10);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const MISSED_GRACE_MINUTES = 20;

  let alertsSent = 0;
  const usersSnap = await db.collection("users").get();

  for (const userDoc of usersSnap.docs) {
    const uid = userDoc.id;

    const [scheduleSnap, medicinesSnap, caregiversSnap] = await Promise.all([
      db.doc(`users/${uid}/schedule/current`).get(),
      db.collection(`users/${uid}/medicines`).get(),
      db.collection(`users/${uid}/caregivers`).get(),
    ]);

    const entries = (scheduleSnap.data()?.entries ?? []) as {
      medicationId: string;
      slots: { time: string; label: string }[];
      flexible: boolean;
    }[];
    if (!entries.length) continue;

    const medicines = medicinesSnap.docs.map((d) => d.data() as { id: string; name: string; completed: boolean });
    const caregivers = caregiversSnap.docs
      .map((d) => d.data() as { caregiverUid?: string; permissions?: { receiveMissedDoseAlerts?: boolean } })
      .filter((c) => c.permissions?.receiveMissedDoseAlerts && c.caregiverUid);
    if (!caregivers.length) continue;

    const careRecipientName = (userDoc.data().displayName as string) || "Someone you care for";

    for (const entry of entries) {
      if (entry.flexible) continue;
      const medicine = medicines.find((m) => m.id === entry.medicationId);
      if (!medicine || medicine.completed) continue;

      for (const slot of entry.slots) {
        const [h, m] = slot.time.split(":").map(Number);
        const minutesLate = nowMinutes - (h * 60 + m);
        if (minutesLate < MISSED_GRACE_MINUTES || minutesLate > MISSED_GRACE_MINUTES + 15) continue;

        const alertMarkerRef = db.doc(`users/${uid}/missedDoseAlerts/${todayKey}-${entry.medicationId}-${slot.time}`);
        if ((await alertMarkerRef.get()).exists) continue;
        await alertMarkerRef.set({ sentAt: new Date().toISOString() });

        for (const caregiver of caregivers) {
          const caregiverProfile = await db.doc(`users/${caregiver.caregiverUid}`).get();
          const token = caregiverProfile.data()?.pushToken as string | undefined;
          if (!token) continue;
          await sendExpoPush(token, "⚠ Missed medicine", `${careRecipientName} hasn't marked ${medicine.name} (${slot.label} ${slot.time}) as taken.`);
          alertsSent++;
        }
      }
    }
  }

  return NextResponse.json({ ok: true, alertsSent, checkedAt: now.toISOString() });
}
