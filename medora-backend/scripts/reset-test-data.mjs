#!/usr/bin/env node
/**
 * ONE-TIME, MANUAL test-data cleanup for Medora's Firebase project.
 *
 * NOT wired into any build/deploy step and NEVER run automatically —
 * you invoke this yourself, on purpose, after reviewing exactly what
 * it's about to touch. Defaults to a DRY RUN (lists what it would
 * delete, deletes nothing) unless you pass --confirm.
 *
 * What this does NOT touch: Firestore rules, Firestore indexes, the
 * shared medicine reference database (data/processed/*.json — not a
 * Firestore collection at all, it's bundled app data), any Firebase
 * Auth user or Firestore document you don't explicitly list below,
 * and any other project's data.
 *
 * Usage:
 *   node scripts/reset-test-data.mjs                 # dry run (default)
 *   node scripts/reset-test-data.mjs --confirm        # actually deletes
 *
 * Requires the same Firebase Admin env vars medora-backend already
 * uses for its invitation routes: FIREBASE_PROJECT_ID,
 * FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY (see .env.local.example).
 * Run from the medora-backend directory so those env vars load the
 * same way (`node -r dotenv/config scripts/reset-test-data.mjs` if
 * you're not already sourcing them another way).
 */

import { cert, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { getAuth } from "firebase-admin/auth";

// ============================================================
// EDIT THIS: exactly which test identities to remove.
// Emails are matched case-insensitively/trimmed automatically.
// ============================================================
const TEST_EMAILS = [
  // "test-patient@example.com",
  // "test-caregiver@example.com",
];

const CONFIRM = process.argv.includes("--confirm");

function normalizeEmail(email) {
  return email.trim().toLowerCase();
}

function getAdminApp() {
  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n");
  if (!projectId || !clientEmail || !privateKey) {
    throw new Error("Set FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY before running this.");
  }
  return initializeApp({ credential: cert({ projectId, clientEmail, privateKey }) });
}

/** Deletes every document in a subcollection — Firestore does NOT do this automatically when you delete the parent document. */
async function deleteSubcollection(db, path, plan) {
  const snap = await db.collection(path).get();
  for (const doc of snap.docs) {
    plan.push({ kind: "doc", path: doc.ref.path });
    if (CONFIRM) await doc.ref.delete();
  }
}

async function main() {
  if (TEST_EMAILS.length === 0) {
    console.log("TEST_EMAILS is empty — edit this file to list the exact test account emails first. Exiting.");
    return;
  }

  const app = getAdminApp();
  const db = getFirestore(app);
  const authAdmin = getAuth(app);
  const plan = [];

  console.log(CONFIRM ? "*** LIVE RUN — will actually delete ***" : "--- DRY RUN (nothing will be deleted; pass --confirm to actually delete) ---");

  const normalizedEmails = TEST_EMAILS.map(normalizeEmail);
  const uids = [];

  // 1. Resolve each test email to its Firebase Auth uid (if it exists).
  for (const email of normalizedEmails) {
    try {
      const userRecord = await authAdmin.getUserByEmail(email);
      uids.push(userRecord.uid);
      plan.push({ kind: "auth-user", uid: userRecord.uid, email });
    } catch {
      console.log(`No Firebase Auth user for ${email} — skipping Auth deletion for it.`);
    }
  }

  // 2. Every users/{uid} document and its known subcollections.
  const SUBCOLLECTIONS = ["medicines", "prescriptions", "appointments", "caregivers", "wellness", "schedule", "emergency", "missedDoseAlerts"];
  for (const uid of uids) {
    for (const sub of SUBCOLLECTIONS) {
      await deleteSubcollection(db, `users/${uid}/${sub}`, plan);
    }
    plan.push({ kind: "doc", path: `users/${uid}` });
    if (CONFIRM) await db.doc(`users/${uid}`).delete();
  }

  // 2b. Any OTHER patient's `caregivers/{uid}` subcollection entry
  // keyed by one of these test uids (a test caregiver may have been
  // accepted onto a DIFFERENT, non-test patient's account during
  // testing) — collectionGroup scan, not just the test users' own docs.
  if (uids.length) {
    const caregiversGroup = await db.collectionGroup("caregivers").get();
    for (const doc of caregiversGroup.docs) {
      if (uids.includes(doc.id) || uids.includes(doc.data()?.caregiverUid)) {
        plan.push({ kind: "doc", path: doc.ref.path });
        if (CONFIRM) await doc.ref.delete();
      }
    }
  }

  // 3. usersByEmail/{email} lookup documents.
  for (const email of normalizedEmails) {
    const ref = db.doc(`usersByEmail/${email}`);
    if ((await ref.get()).exists) {
      plan.push({ kind: "doc", path: ref.path });
      if (CONFIRM) await ref.delete();
    }
  }

  // 4. caregiverInvitations — match on ANY field (new or legacy names)
  // that could reference a test uid or test email, in either direction.
  const invitationsSnap = await db.collection("caregiverInvitations").get();
  for (const doc of invitationsSnap.docs) {
    const d = doc.data();
    const referencesTestData =
      uids.includes(d.patientUid) ||
      uids.includes(d.inviterUid) ||
      uids.includes(d.linkedUid) ||
      uids.includes(d.caregiverUid) ||
      normalizedEmails.includes((d.patientEmail || "").toLowerCase()) ||
      normalizedEmails.includes((d.inviterEmail || "").toLowerCase()) ||
      normalizedEmails.includes((d.linkedEmail || "").toLowerCase()) ||
      normalizedEmails.includes((d.caregiverEmail || "").toLowerCase());
    if (referencesTestData) {
      plan.push({ kind: "doc", path: doc.ref.path });
      if (CONFIRM) await doc.ref.delete();
    }
  }

  // 5. Firebase Auth users themselves — LAST, so nothing above needed
  // an Auth lookup that no longer resolves mid-script.
  for (const uid of uids) {
    plan.push({ kind: "auth-delete", uid });
    if (CONFIRM) await authAdmin.deleteUser(uid);
  }

  console.log(`\n${CONFIRM ? "Deleted" : "Would delete"} ${plan.length} item(s):`);
  for (const item of plan) console.log(" -", JSON.stringify(item));

  if (!CONFIRM) {
    console.log("\nThis was a dry run — nothing was deleted. Re-run with --confirm to actually delete the items listed above.");
  }
}

main().catch((err) => {
  console.error("Reset script failed:", err);
  process.exit(1);
});
