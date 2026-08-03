import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getAdminFirestore } from "@/lib/firebaseAdmin";
import { sendExpoPush } from "@/lib/push/expoPush";
import { nowMinutesIn, todayKeyIn } from "@/lib/scheduling/timezone";

/**
 * Constant-time secret comparison — a plain `===`/`!==` string compare
 * short-circuits on the first mismatched character, so how LONG the
 * comparison takes leaks information about how many leading characters
 * of a guess were correct (a classic timing side-channel). `timingSafeEqual`
 * requires equal-length buffers; two different-length strings are
 * trivially "not equal" and are rejected before ever reaching it —
 * comparing lengths first doesn't reintroduce the same class of leak,
 * since the secret's length isn't itself meant to be secret (only its
 * content is), and every real caller (the GitHub Actions workflow) sends
 * the exact configured value or nothing.
 */
function secretsMatch(provided: string, configured: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(configured);
  return a.length === b.length && timingSafeEqual(a, b);
}

// firebase-admin needs the Node.js runtime, not Edge. Also opts this
// out of any static/ISR caching — a scheduled scan must run fresh
// every single call, never serve a cached response.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Best-effort raise of the allowed execution time where the host
// supports it (mirrors ocr/extract and assistant/chat) — a full-table
// scan across every user is the single slowest route in this app.
export const maxDuration = 60;

const MISSED_GRACE_MINUTES = 20;
// How many users' schedule/medicines/caregivers reads run concurrently.
// The original implementation processed users one at a time — entirely
// sequential across (eventually) thousands of users, each doing 3+
// Firestore round-trips, which risks exceeding any serverless
// function's execution window long before 10,000 users. Chunked
// concurrency bounds memory/connection use while still finishing in a
// small fraction of the time a fully sequential scan would take.
const USER_CONCURRENCY = 25;

/** gRPC status code Firestore's Admin SDK sets on a `.create()` conflict — see google-gax's Status enum. Anything else (a permissions problem, a transient outage) must not be silently indistinguishable from "already sent," or a systemic failure would report as a perfectly healthy `alertsSent: 0` run. */
const FIRESTORE_ALREADY_EXISTS = 6;

async function processUser(
  db: FirebaseFirestore.Firestore,
  userDoc: FirebaseFirestore.QueryDocumentSnapshot,
  now: Date
): Promise<{ alertsSent: number; claimErrors: number }> {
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
  if (!entries.length) return { alertsSent: 0, claimErrors: 0 };

  const caregivers = caregiversSnap.docs
    .map((d) => d.data() as { caregiverUid?: string; permissions?: { receiveMissedDoseAlerts?: boolean } })
    .filter((c) => c.permissions?.receiveMissedDoseAlerts && c.caregiverUid);
  if (!caregivers.length) return { alertsSent: 0, claimErrors: 0 };

  const timezone = scheduleSnap.data()?.timezone as string | undefined;
  const nowMinutes = nowMinutesIn(now, timezone);
  const todayKey = todayKeyIn(now, timezone);

  const medicines = medicinesSnap.docs.map((d) => d.data() as { id: string; name: string; completed: boolean });
  const careRecipientName = (userDoc.data().displayName as string) || "Someone you care for";

  // Batch-fetch every qualifying caregiver's push token ONCE per user,
  // in a single Firestore RPC (getAll), rather than re-reading the same
  // caregiver profile from scratch for every overdue slot below. The
  // previous version did one sequential db.doc(...).get() per caregiver
  // PER overdue slot — an N+1-inside-an-N+1: a user with, say, 3 overdue
  // slots and 2 caregivers made 6 sequential round-trips for what is
  // really only 2 distinct documents. Caregiver push tokens can't
  // meaningfully change mid-request, so one snapshot per user is correct.
  const caregiverTokens = new Map<string, string>();
  if (caregivers.length) {
    const refs = caregivers.map((c) => db.doc(`users/${c.caregiverUid}`));
    const snaps = await db.getAll(...refs);
    for (const snap of snaps) {
      const token = snap.data()?.pushToken as string | undefined;
      if (token) caregiverTokens.set(snap.id, token);
    }
  }

  let alertsSent = 0;
  let claimErrors = 0;

  for (const entry of entries) {
    if (entry.flexible) continue;
    const medicine = medicines.find((m) => m.id === entry.medicationId);
    if (!medicine || medicine.completed) continue;

    for (const slot of entry.slots) {
      const [h, m] = slot.time.split(":").map(Number);
      const minutesLate = nowMinutes - (h * 60 + m);
      if (minutesLate < MISSED_GRACE_MINUTES || minutesLate > MISSED_GRACE_MINUTES + 15) continue;

      // Atomic idempotency guard: .create() fails (rather than
      // silently overwriting) if this exact marker already exists,
      // which a plain get()-then-set() cannot guarantee under
      // concurrent invocations (two overlapping scheduler runs, or a
      // manual workflow_dispatch firing while the scheduled one is
      // still in flight) — those could otherwise both observe "no
      // marker yet" and both go on to alert every caregiver twice.
      //
      // Only a genuine ALREADY_EXISTS conflict is the expected,
      // silent case. Any other error (permissions, a transient
      // outage) must be logged and counted, not swallowed identically
      // — otherwise a systemic failure (e.g. every create() failing
      // for an unrelated reason) would report as a perfectly healthy
      // `alertsSent: 0` run with nothing to indicate real alerts
      // never went out.
      const alertMarkerRef = db.doc(`users/${uid}/missedDoseAlerts/${todayKey}-${entry.medicationId}-${slot.time}`);
      try {
        await alertMarkerRef.create({ sentAt: new Date().toISOString() });
      } catch (err) {
        if ((err as { code?: number })?.code !== FIRESTORE_ALREADY_EXISTS) {
          claimErrors++;
          console.error("[medora] missed-dose-check: failed to claim alert marker", err);
        }
        continue;
      }

      for (const caregiver of caregivers) {
        const token = caregiver.caregiverUid ? caregiverTokens.get(caregiver.caregiverUid) : undefined;
        if (!token) continue;
        const sent = await sendExpoPush(
          token,
          "⚠ Missed medicine",
          `${careRecipientName} hasn't marked ${medicine.name} (${slot.label} ${slot.time}) as taken.`
        );
        if (sent) alertsSent++;
      }
    }
  }

  return { alertsSent, claimErrors };
}

/**
 * GET /api/cron/missed-dose-check
 * Requires an `x-cron-secret: <CRON_SECRET>` header (query-string secrets
 * risk appearing in access logs, so that fallback was intentionally removed).
 *
 * Replaces the Firebase Cloud Function `checkMissedDosesAndAlertCaregivers`
 * (an `onSchedule` trigger running every 15 minutes — Cloud Functions
 * schedulers require the Blaze billing plan, which this project must
 * not use). The scanning logic itself is unchanged: for every user
 * with an active schedule, find dose slots overdue by more than the
 * grace period and not yet marked complete, and push every linked
 * caregiver/family member who has `receiveMissedDoseAlerts` enabled —
 * now compared against each user's OWN local time (see nowMinutesIn
 * above), processed in bounded-concurrency batches instead of one
 * user at a time, and with one user's failure never aborting the scan
 * for everyone after them in iteration order.
 *
 * IMPORTANT — this route contains real, working logic, but nothing
 * calls it on a schedule by itself. A Next.js route handler only runs
 * when something sends it an HTTP request; there is no free,
 * always-on scheduler built into Firebase Spark or a typical Next.js
 * host. You must point some external, genuinely free scheduler at
 * this URL every ~15 minutes — e.g. a GitHub Actions scheduled
 * workflow (see .github/workflows/missed-dose-cron.yml) or a free
 * tier of cron-job.org.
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

  // Header only — a query-string secret risks appearing in hosting/proxy
  // access logs (and browser history, if this URL were ever opened
  // manually) even though the app code itself never logs it. The only
  // real caller (.github/workflows/missed-dose-cron.yml) already sends
  // it via the x-cron-secret header.
  const providedSecret = request.headers.get("x-cron-secret");
  if (!providedSecret || !secretsMatch(providedSecret, configuredSecret)) {
    return NextResponse.json({ error: "Invalid or missing cron secret." }, { status: 401 });
  }

  const db = getAdminFirestore();
  const now = new Date();

  let alertsSent = 0;
  let usersFailed = 0;
  let claimErrors = 0;
  const usersSnap = await db.collection("users").get();
  const docs = usersSnap.docs;

  for (let i = 0; i < docs.length; i += USER_CONCURRENCY) {
    const chunk = docs.slice(i, i + USER_CONCURRENCY);
    const results = await Promise.allSettled(chunk.map((userDoc) => processUser(db, userDoc, now)));
    for (const result of results) {
      if (result.status === "fulfilled") {
        alertsSent += result.value.alertsSent;
        claimErrors += result.value.claimErrors;
      } else {
        // One user's malformed data or a transient read failure must
        // never abort the scan for the other 9,999 — log and move on.
        usersFailed++;
        console.error("[medora] missed-dose-check: failed processing one user", result.reason);
      }
    }
  }

  return NextResponse.json({ ok: true, alertsSent, usersFailed, claimErrors, checkedAt: now.toISOString() });
}
