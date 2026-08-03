import "server-only";
import { cert, getApps, initializeApp, type App } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";

/**
 * Server-only Firebase Admin SDK — this is what lets medora-backend
 * verify a mobile client's Firebase ID token and perform privileged
 * Firestore writes (creating a family/caregiver relationship record
 * under a patient's own account, which Firestore's security rules
 * correctly refuse to let the accepting party write themselves).
 *
 * Deliberately NOT a Cloud Function: the Admin SDK itself has no
 * dependency on Firebase's Blaze billing plan — it's a plain
 * server-side client library that authenticates as a service account
 * and calls the same Firestore/Auth APIs any client would, just with
 * elevated trust. Blaze is only required to *deploy Cloud Functions*;
 * calling Firestore/Auth Admin APIs from an ordinary Next.js server
 * (this app) costs nothing beyond Firestore's own Spark-plan free
 * quota, same as the mobile app's own reads/writes.
 *
 * Requires a service account key (Firebase Console → Project Settings
 * → Service Accounts → Generate new private key) with its three
 * fields set as env vars — see .env.local.example. Never commit the
 * key file; never expose these values to the client (no EXPO_PUBLIC_*
 * or NEXT_PUBLIC_* prefix, and this module is only ever imported from
 * server-side route handlers).
 */
function getAdminApp(): App {
  if (getApps().length) return getApps()[0];

  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  // Service account keys paste their private key with literal "\n"
  // sequences when stored in a single-line env var — this restores
  // real newlines, which the key parser requires.
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n");

  if (!projectId || !clientEmail || !privateKey) {
    throw new Error(
      "Firebase Admin is not configured — set FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, and FIREBASE_PRIVATE_KEY " +
        "(from a Firebase service account key) as server-side environment variables."
    );
  }

  // Optional — only needed by getAdminStorage() (account deletion's file
  // cleanup). Defaults to the modern bucket-naming convention, which
  // matches this project; set explicitly if a project predates it and
  // still uses the older `{projectId}.appspot.com` bucket.
  const storageBucket = process.env.FIREBASE_STORAGE_BUCKET ?? `${projectId}.firebasestorage.app`;

  return initializeApp({ credential: cert({ projectId, clientEmail, privateKey }), storageBucket });
}

export function getAdminAuth() {
  return getAuth(getAdminApp());
}

export function getAdminFirestore() {
  return getFirestore(getAdminApp());
}

export function getAdminStorage() {
  return getStorage(getAdminApp());
}
