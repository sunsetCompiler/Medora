import {
  doc,
  setDoc,
  getDoc,
  collection,
  collectionGroup,
  addDoc,
  query,
  orderBy,
  where,
  limit,
  getDocs,
  deleteDoc,
  writeBatch,
  serverTimestamp,
  Timestamp,
  FirestoreError,
} from "firebase/firestore";
import { firestore, auth } from "./config";
import type {
  Medicine,
  MedicationSchedule,
  InteractionFinding,
  ExtractedPrescriptionMeta,
} from "@/lib/api/types";
import type { UserRole, RelationshipType } from "@/lib/types/roles";

/**
 * Maps raw Firestore error codes to messages a user can actually act
 * on, rather than surfacing "FirebaseError: 7 PERMISSION_DENIED: ..."
 * verbatim in the UI. Every exported function below routes its errors
 * through this so no screen has to know Firestore's error codes.
 *
 * "permission-denied" specifically used to always say "try signing in
 * again" — misleading for an already-authenticated user hitting a
 * genuine rules/data mismatch (e.g. the "Your Patients" screen's
 * collection-group query), which has nothing to do with their session
 * being invalid. `auth.currentUser` is checked to tell those apart:
 * only a truly missing session gets the reauthentication suggestion.
 */
function toFriendlyError(err: unknown): Error {
  const code = (err as FirestoreError)?.code;

  switch (code) {
    case "permission-denied":
      return auth.currentUser
        ? new Error("You don't have access to that.")
        : new Error("You don't have permission to do that. Try signing in again.");
    case "unavailable":
    case "deadline-exceeded":
      return new Error("You appear to be offline. Please check your connection and try again.");
    case "not-found":
      return new Error("That item no longer exists — it may have been removed already.");
    case "cancelled":
      return new Error("That request was cancelled. Please try again.");
    default:
      return err instanceof Error ? err : new Error("Something went wrong. Please try again.");
  }
}

/**
 * Recursively replaces `undefined` field values with `null` so
 * setDoc()/updateDoc() never throw "Unsupported field value:
 * undefined" — the Firestore SDK rejects undefined field values
 * outright (the appointment/onboarding forms send optional fields as
 * `|| undefined` when unset). Plain objects and arrays are rebuilt
 * field-by-field; everything else passes through untouched — a JSON
 * round-trip would destroy Firestore value objects, most importantly
 * `serverTimestamp()` (serialized to a literal `{_methodName:
 * "serverTimestamp"}` map instead of staying a FieldValue sentinel,
 * which the SDK recognizes via instanceof, not by that key).
 */
function removeUndefined<T>(value: T): T {
  if (value === undefined) return null as unknown as T;
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value.map((v) => removeUndefined(v)) as unknown as T;
  }

  // Non-plain objects (Date, Timestamp, FieldValue sentinels like
  // serverTimestamp(), GeoPoint, custom class instances, ...) must be
  // handed to Firestore untouched — only undefined needs replacing.
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return value;

  const out: Record<string, unknown> = {};
  for (const [key, v] of Object.entries(value)) {
    out[key] = removeUndefined(v);
  }
  return out as T;
}

/**
 * Firestore layout (each user's data lives entirely under their own
 * uid, per the "no shared data, no local-only storage" requirement):
 *
 * users/{uid}                                  - profile + reminder preferences
 * users/{uid}/prescriptions/{prescriptionId}   - one doc per scanned prescription
 * users/{uid}/medicines/{medicineId}           - the user's current active medicines
 */

export interface UserProfile {
  email: string;
  displayName: string;
  age?: number;
  createdAt?: Timestamp;
  reminderPreferences?: ReminderPreferences;
  /** This device's Expo push token — the delivery target for caregiver alerts (missed-dose, appointment, wellness). See lib/notifications/push-token.ts. */
  pushToken?: string;
  /**
   * The account's primary role. Absent on any account created before
   * this field existed — Medora was previously a patient-only app, so
   * `resolveUserRole()` (lib/types/roles.ts) treats a missing role as
   * "patient" everywhere it's read, rather than requiring a migration
   * script or locking existing users out. Once set, firestore.rules
   * forbids changing it via a client update (see the `role` rule on
   * `users/{uid}`) — a role is chosen once, at onboarding, not
   * self-escalated later.
   */
  role?: UserRole;
  /**
   * The AUTHORITATIVE "has this account finished mandatory onboarding"
   * signal — set once, at the end of app/onboarding-profile.tsx. This
   * (not a local AsyncStorage flag) is what app/_layout.tsx's startup
   * routing checks, specifically because a local flag can be wiped
   * (app reinstall, Expo Go reset, cleared storage) while the account
   * itself remains fully set up — a returning, already-onboarded user
   * must never be routed back through onboarding just because this
   * device's cache was cleared. See lib/onboarding-storage.ts for the
   * local cache these fields are mirrored into for fast/offline reads.
   */
  onboardingCompletedAt?: Timestamp;
  /** Authoritative Terms & Privacy acceptance for this account — same reasoning as onboardingCompletedAt above. */
  termsAcceptedAt?: Timestamp;
  /** Authoritative "has this account seen the post-onboarding feature walkthrough" — same reasoning as onboardingCompletedAt above. */
  hasSeenWalkthrough?: boolean;
}

export interface ReminderPreferences {
  browserEnabled: boolean;
  emailEnabled: boolean;
}

const DEFAULT_REMINDER_PREFERENCES: ReminderPreferences = {
  browserEnabled: true,
  emailEnabled: false,
};

export async function createUserProfile(
  uid: string,
  data: { email: string; displayName: string; role?: UserRole }
): Promise<void> {
  try {
    const normalizedEmail = data.email.trim().toLowerCase();
    const ref = doc(firestore, "users", uid);
    const existing = await getDoc(ref);
    if (existing.exists()) return; // don't clobber an existing profile on repeat sign-in

    await setDoc(ref, {
      // Stored normalized (not verbatim as typed/returned by the auth
      // provider) so every later comparison — the invitation lookup
      // below, dedupe checks, self-invite checks — can always compare
      // like-for-like without each caller re-normalizing a value that
      // should have been consistent from the start.
      email: normalizedEmail,
      displayName: data.displayName,
      ...(data.role ? { role: data.role } : {}),
      createdAt: serverTimestamp(),
      reminderPreferences: DEFAULT_REMINDER_PREFERENCES,
    });

    // A real, queryable email->uid lookup — this is what lets the
    // caregiver invitation flow (lib/firebase/caregiverInvitations.ts)
    // actually check "does this email belong to an existing Medora
    // account" via a single-document read, rather than faking that
    // check or requiring a backend. Firestore security rules must
    // allow any authenticated user to READ (never list/enumerate,
    // never write another uid's) this specific document by its exact
    // id — see firestore.rules.
    await setDoc(doc(firestore, "usersByEmail", normalizedEmail), {
      uid,
      displayName: data.displayName,
    });
  } catch (err) {
    throw toFriendlyError(err);
  }
}

/** Looks up whether an email belongs to an existing Medora account — a real Firestore read, not a guess or a mock. Returns null if there's no account with that email. */
export async function findUserByEmail(
  email: string
): Promise<{ uid: string; displayName: string } | null> {
  try {
    const snap = await getDoc(doc(firestore, "usersByEmail", email.trim().toLowerCase()));
    return snap.exists() ? (snap.data() as { uid: string; displayName: string }) : null;
  } catch (err) {
    throw toFriendlyError(err);
  }
}

/**
 * Self-heals the email -> uid lookup for the CURRENTLY authenticated
 * account. Exists because `usersByEmail` was added after this app
 * already had real accounts, so some existing accounts have a
 * `users/{uid}` profile with a real email but no corresponding
 * `usersByEmail/{email}` document — invisible to `findUserByEmail`,
 * which is exactly why "Connect to a Patient"/"Invite Someone" can
 * fail to find a genuinely existing account. Safe to call on every
 * login: it only ever writes the CALLER's own uid under their own
 * email (satisfies firestore.rules' `usersByEmail` write rule
 * unconditionally), is idempotent, and never touches anyone else's
 * data. `email` should be the account's real, authoritative address —
 * pass Firebase Auth's own `user.email`, not a possibly-stale
 * Firestore field.
 */
export async function ensureUserEmailIndexed(uid: string, email: string): Promise<void> {
  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail) return;

  try {
    const [profileSnap, indexSnap] = await Promise.all([
      getDoc(doc(firestore, "users", uid)),
      getDoc(doc(firestore, "usersByEmail", normalizedEmail)),
    ]);

    const displayName = (profileSnap.data()?.displayName as string | undefined) ?? "";
    const indexedUid = indexSnap.data()?.uid as string | undefined;

    const writes: Promise<unknown>[] = [];
    if (indexedUid !== uid) {
      writes.push(setDoc(doc(firestore, "usersByEmail", normalizedEmail), { uid, displayName }));
    }
    if (profileSnap.exists() && profileSnap.data()?.email !== normalizedEmail) {
      writes.push(setDoc(doc(firestore, "users", uid), { email: normalizedEmail }, { merge: true }));
    }
    await Promise.all(writes);
  } catch {
    // Best-effort self-heal — never blocks app startup, and the next
    // session tries again if this one couldn't reach Firestore.
  }
}

export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  try {
    const snap = await getDoc(doc(firestore, "users", uid));
    return snap.exists() ? (snap.data() as UserProfile) : null;
  } catch (err) {
    throw toFriendlyError(err);
  }
}

/**
 * Uses setDoc(..., {merge: true}) rather than updateDoc so this never
 * throws "No document to update" — a real possibility if the user's
 * profile document hasn't been created yet (e.g. a Google sign-in that
 * raced with createUserProfile, or an account created before this field
 * existed). Merge-writing achieves the same "just update this one
 * field" result without requiring the document to already exist.
 */
export async function updateReminderPreferences(
  uid: string,
  preferences: Partial<ReminderPreferences>
): Promise<void> {
  try {
    await setDoc(
      doc(firestore, "users", uid),
      { reminderPreferences: preferences },
      { merge: true }
    );
  } catch (err) {
    throw toFriendlyError(err);
  }
}

/** Updates arbitrary top-level profile fields (age, etc.) — used by the onboarding profile step. */
export async function updateUserProfileFields(
  uid: string,
  changes: Partial<Omit<UserProfile, "email" | "createdAt">>
): Promise<void> {
  try {
    await setDoc(doc(firestore, "users", uid), changes, { merge: true });
  } catch (err) {
    throw toFriendlyError(err);
  }
}

/** Marks mandatory onboarding complete AUTHORITATIVELY, in Firestore — see UserProfile.onboardingCompletedAt's doc comment for why this (not just a local flag) is the source of truth app/_layout.tsx routes on. */
export async function markOnboardingCompletedInProfile(uid: string): Promise<void> {
  try {
    await setDoc(doc(firestore, "users", uid), { onboardingCompletedAt: serverTimestamp() }, { merge: true });
  } catch (err) {
    throw toFriendlyError(err);
  }
}

/** Marks Terms & Privacy accepted AUTHORITATIVELY, in Firestore, for this specific account. */
export async function markTermsAcceptedInProfile(uid: string): Promise<void> {
  try {
    await setDoc(doc(firestore, "users", uid), { termsAcceptedAt: serverTimestamp() }, { merge: true });
  } catch (err) {
    throw toFriendlyError(err);
  }
}

/** Marks the feature walkthrough seen AUTHORITATIVELY, in Firestore, for this specific account. */
export async function markWalkthroughSeenInProfile(uid: string): Promise<void> {
  try {
    await setDoc(doc(firestore, "users", uid), { hasSeenWalkthrough: true }, { merge: true });
  } catch (err) {
    throw toFriendlyError(err);
  }
}

export interface PrescriptionRecord {
  id: string;
  uploadedAt: Timestamp;
  imageUrl?: string;
  ocrText: string;
  doctorName?: string;
  clinicName?: string;
  diagnosis?: string;
  medicines: Medicine[];
  schedule: MedicationSchedule[];
  interactions: InteractionFinding[];
  safetySummary: string;
}

export async function savePrescription(
  uid: string,
  data: {
    imageUrl?: string;
    ocrText: string;
    meta: ExtractedPrescriptionMeta;
    medicines: Medicine[];
    schedule: MedicationSchedule[];
    interactions: InteractionFinding[];
    safetySummary: string;
  }
): Promise<string> {
  try {
    const ref = await addDoc(
  collection(firestore, "users", uid, "prescriptions"),
  removeUndefined({
    uploadedAt: serverTimestamp(),
    imageUrl: data.imageUrl ?? null,
    ocrText: data.ocrText,
    doctorName: data.meta.doctorName ?? null,
    clinicName: data.meta.clinicName ?? null,
    diagnosis: data.meta.diagnosis ?? null,
    medicines: data.medicines,
    schedule: data.schedule,
    interactions: data.interactions,
    safetySummary: data.safetySummary,
  })
);
    return ref.id;
  } catch (err) {
    throw toFriendlyError(err);
  }
}

// This query previously had no limit — every prescription a user has
// ever scanned was fetched on every History-tab focus, growing
// unbounded over a multi-year account's lifetime. This bound doesn't
// add pagination/"load more" (a real UI feature, out of scope for this
// pass) — it's a safety cap so the query itself can never grow
// unbounded; 200 is comfortably beyond what any real user has actually
// accumulated today.
const PRESCRIPTION_HISTORY_LIMIT = 200;

export async function getPrescriptionHistory(uid: string): Promise<PrescriptionRecord[]> {
  try {
    const q = query(
      collection(firestore, "users", uid, "prescriptions"),
      orderBy("uploadedAt", "desc"),
      limit(PRESCRIPTION_HISTORY_LIMIT)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as PrescriptionRecord);
  } catch (err) {
    throw toFriendlyError(err);
  }
}

export async function getPrescriptionById(
  uid: string,
  prescriptionId: string
): Promise<PrescriptionRecord | null> {
  try {
    const snap = await getDoc(doc(firestore, "users", uid, "prescriptions", prescriptionId));
    return snap.exists() ? ({ id: snap.id, ...snap.data() } as PrescriptionRecord) : null;
  } catch (err) {
    throw toFriendlyError(err);
  }
}

export async function deletePrescription(uid: string, prescriptionId: string): Promise<void> {
  try {
    await deleteDoc(doc(firestore, "users", uid, "prescriptions", prescriptionId));
  } catch (err) {
    throw toFriendlyError(err);
  }
}

/**
 * Deletes a prescription AND every active medicine that was imported
 * from it, so nothing orphaned is left behind: no medicine referencing
 * a prescription that no longer exists, and — because removing a
 * medicine from the active list and then recomputing the schedule is
 * exactly what lib/stores/medication-store.ts's loadMedicines() /
 * refreshSchedule() already do — no stale schedule entries or local
 * reminder notifications for those medicines either. Callers should
 * follow this up with useMedicationStore's loadMedicines(uid) to make
 * that final cleanup happen (see app/history/[id].tsx).
 *
 * Medicines saved before the prescriptionId field existed simply won't
 * match anything here and are left untouched, which is the correct,
 * safe behavior for data that predates this linkage.
 */
export async function deletePrescriptionCascade(uid: string, prescriptionId: string): Promise<void> {
  try {
    const medicinesRef = collection(firestore, "users", uid, "medicines");
    const linkedMedicines = await getDocs(
      query(medicinesRef, where("prescriptionId", "==", prescriptionId))
    );

    const batch = writeBatch(firestore);
    batch.delete(doc(firestore, "users", uid, "prescriptions", prescriptionId));
    for (const medicineDoc of linkedMedicines.docs) {
      batch.delete(medicineDoc.ref);
    }
    await batch.commit();
  } catch (err) {
    throw toFriendlyError(err);
  }
}

/** The user's current active medicines (imported from a reviewed prescription). */
export async function getActiveMedicines(uid: string): Promise<Medicine[]> {
  try {
    const snap = await getDocs(collection(firestore, "users", uid, "medicines"));
    return snap.docs.map((d) => d.data() as Medicine);
  } catch (err) {
    throw toFriendlyError(err);
  }
}

export async function addActiveMedicine(uid: string, medicine: Medicine): Promise<void> {
  try {
    await setDoc(
  doc(firestore, "users", uid, "medicines", medicine.id),
  removeUndefined(medicine)
);
  } catch (err) {
    throw toFriendlyError(err);
  }
}

/**
 * Writes every medicine from one scanned prescription atomically —
 * all of them land, or (on any failure, including the app being
 * killed mid-write) none of them do. Added specifically because the
 * upload flow (app/upload/review.tsx) used to call addActiveMedicine
 * in a sequential loop: if the app was closed or lost connectivity
 * partway through, whichever medicines hadn't been written yet were
 * silently lost with no indication to the person that their
 * prescription was only partially saved.
 */
export async function addActiveMedicines(uid: string, medicines: Medicine[]): Promise<void> {
  if (!medicines.length) return;
  try {
    const batch = writeBatch(firestore);
    for (const medicine of medicines) {
      batch.set(doc(firestore, "users", uid, "medicines", medicine.id), removeUndefined(medicine));
    }
    await batch.commit();
  } catch (err) {
    throw toFriendlyError(err);
  }
}

export async function removeActiveMedicine(uid: string, medicineId: string): Promise<void> {
  try {
    await deleteDoc(doc(firestore, "users", uid, "medicines", medicineId));
  } catch (err) {
    // Removing something that's already gone (e.g. deleted from another
    // device a moment ago) should feel like success, not an error.
    if ((err as FirestoreError)?.code === "not-found") return;
    throw toFriendlyError(err);
  }
}

export async function updateActiveMedicine(uid: string, medicine: Medicine): Promise<void> {
  try {
    await setDoc(
  doc(firestore, "users", uid, "medicines", medicine.id),
  removeUndefined(medicine)
);
  } catch (err) {
    throw toFriendlyError(err);
  }
}

/**
 * Uses setDoc(..., {merge: true}) instead of updateDoc so toggling a
 * medicine as completed can never throw "No document to update" if the
 * medicine was concurrently removed (e.g. from another device) — it
 * simply recreates a minimal doc with the completed flag rather than
 * crashing the toggle interaction. The medication store's own list
 * stays the source of truth for what's actually still active.
 */
export async function setMedicineCompleted(
  uid: string,
  medicineId: string,
  completed: boolean
): Promise<void> {
  try {
    await setDoc(
      doc(firestore, "users", uid, "medicines", medicineId),
      { completed },
      { merge: true }
    );
  } catch (err) {
    throw toFriendlyError(err);
  }
}

/** A doctor's appointment the person has added — entirely separate from prescriptions/medicines, stored in its own collection. */
export type AppointmentType = "in-person" | "online";
export type AppointmentStatus = "upcoming" | "completed" | "cancelled" | "missed";

export interface AppointmentAttachment {
  id: string;
  name: string;
  url: string;
  kind: "pdf" | "image";
}

export interface FollowUp {
  label: string; // e.g. "2 weeks", "1 month", "Custom"
  days: number;
}

/** A doctor's appointment the person has added — entirely separate from prescriptions/medicines, stored in its own collection. */
export interface Appointment {
  id: string;
  doctorName: string;
  /** ISO date, "yyyy-mm-dd". */
  date: string;
  /** "HH:mm", 24-hour. */
  time: string;
  hospital?: string;
  /** In-person only — used both for display and to build the "Open Navigation" maps link. */
  address?: string;
  specialty?: string;
  notes?: string;
  type: AppointmentType;
  /** In-person only: how many minutes it typically takes this person to reach the clinic — used to time the "leave now" reminder. */
  travelMinutes?: number;
  /** Online only. */
  meetingLink?: string;
  attachments: AppointmentAttachment[];
  bringMedicines: boolean;
  followUp?: FollowUp;
  status: AppointmentStatus;
  /** Set once the "did you attend?" prompt has been shown, so it's never asked twice for the same appointment. */
  attendancePrompted?: boolean;
}

export async function getAppointments(uid: string): Promise<Appointment[]> {
  try {
    const q = query(collection(firestore, "users", uid, "appointments"), orderBy("date", "asc"));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Appointment);
  } catch (err) {
    throw toFriendlyError(err);
  }
}

export async function addAppointment(uid: string, appointment: Appointment): Promise<void> {
  try {
    await setDoc(
      doc(firestore, "users", uid, "appointments", appointment.id),
      // The appointment form builds its payload with optional fields
      // explicitly `undefined` when unset (followUp, travelMinutes,
      // meetingLink, ...) — the Firestore SDK REJECTS setDoc() calls
      // containing an `undefined` field value with
      // "Unsupported field value: undefined", which made every save
      // without a follow-up fail outright. removeUndefined (undefined
      // -> null) is the same convention the medicine writes below use.
      removeUndefined(appointment)
    );
  } catch (err) {
    throw toFriendlyError(err);
  }
}

/** Partial update — used for editing, cancelling, rescheduling, marking status, and attaching files without re-sending the whole appointment. */
export async function updateAppointment(
  uid: string,
  appointmentId: string,
  changes: Partial<Appointment>
): Promise<void> {
  try {
    await setDoc(doc(firestore, "users", uid, "appointments", appointmentId), removeUndefined(changes), {
      merge: true,
    });
  } catch (err) {
    throw toFriendlyError(err);
  }
}

export async function deleteAppointment(uid: string, appointmentId: string): Promise<void> {
  try {
    await deleteDoc(doc(firestore, "users", uid, "appointments", appointmentId));
  } catch (err) {
    if ((err as FirestoreError)?.code === "not-found") return;
    throw toFriendlyError(err);
  }
}

/**
 * What a caregiver is allowed to see/receive — each flag independently
 * toggleable, per the brief. Nothing here actually SENDS anything yet
 * (that would require the caregiver to have their own account and a
 * server-side push mechanism, which is explicitly out of scope: "design
 * the data model to support future authentication and cloud sync, but
 * do not implement authentication yet"). These flags exist so the UI
 * and data shape are ready for that later, without overstating what
 * currently happens — a caregiver record today is purely local
 * (per-primary-user Firestore data), not a second account.
 */
export interface CaregiverPermissions {
  viewMedicines: boolean;
  viewAppointments: boolean;
  viewAdherence: boolean;
  viewRefillReminders: boolean;
  receiveMissedDoseAlerts: boolean;
  receiveAppointmentReminders: boolean;
  receiveWellnessUpdates: boolean;
}

export const DEFAULT_CAREGIVER_PERMISSIONS: CaregiverPermissions = {
  viewMedicines: true,
  viewAppointments: true,
  viewAdherence: false,
  viewRefillReminders: false,
  receiveMissedDoseAlerts: false,
  receiveAppointmentReminders: false,
  receiveWellnessUpdates: false,
};

/** Professional caregivers default to a broader read grant than family (they're typically the ones actively managing dosing on the patient's behalf); family defaults stay narrower per DEFAULT_CAREGIVER_PERMISSIONS. Both remain fully editable by the patient before or after the relationship is active. */
export const DEFAULT_PROFESSIONAL_CAREGIVER_PERMISSIONS: CaregiverPermissions = {
  viewMedicines: true,
  viewAppointments: true,
  viewAdherence: true,
  viewRefillReminders: true,
  receiveMissedDoseAlerts: true,
  receiveAppointmentReminders: true,
  receiveWellnessUpdates: false,
};

export interface Caregiver {
  id: string;
  name: string;
  /** Free-text label, e.g. "Daughter" or a professional title — kept for backward compatibility with records created before relationshipType existed. */
  relationship: string;
  /** "family_member" | "caregiver" — absent on relationships created before this field existed; treat as "family_member" (the only kind the original system supported) when reading legacy records. */
  relationshipType?: RelationshipType;
  phone?: string;
  email?: string;
  photoUrl?: string;
  permissions: CaregiverPermissions;
  /**
   * Set once this caregiver accepts their invitation — links this
   * record to their real Medora account, and is what lets
   * getCaregiverAssignments() below find every person who's shared
   * access with a given caregiver (via a collectionGroup query across
   * every user's "caregivers" subcollection). Absent for a caregiver
   * who hasn't accepted yet (or doesn't have an account at all) — see
   * lib/firebase/caregiverInvitations.ts for the actual invite/accept
   * flow that populates this.
   */
  caregiverUid?: string;
}

/** Legacy-safe read of a Caregiver record's relationship type — records created before this field existed only ever supported family invites. */
export function resolveRelationshipType(caregiver: Pick<Caregiver, "relationshipType">): RelationshipType {
  return caregiver.relationshipType ?? "family_member";
}

export async function getCaregivers(uid: string): Promise<Caregiver[]> {
  try {
    const snap = await getDocs(collection(firestore, "users", uid, "caregivers"));
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Caregiver);
  } catch (err) {
    throw toFriendlyError(err);
  }
}

export async function addCaregiver(uid: string, caregiver: Caregiver): Promise<void> {
  try {
    await setDoc(doc(firestore, "users", uid, "caregivers", caregiver.id), caregiver);
  } catch (err) {
    throw toFriendlyError(err);
  }
}

export async function updateCaregiver(
  uid: string,
  caregiverId: string,
  changes: Partial<Caregiver>
): Promise<void> {
  try {
    await setDoc(doc(firestore, "users", uid, "caregivers", caregiverId), changes, { merge: true });
  } catch (err) {
    throw toFriendlyError(err);
  }
}

/** Deleting a caregiver immediately revokes access — since access is only ever this record existing (no separate token/session to also invalidate), deleting the record IS revoking access. */
export async function deleteCaregiver(uid: string, caregiverId: string): Promise<void> {
  try {
    await deleteDoc(doc(firestore, "users", uid, "caregivers", caregiverId));
  } catch (err) {
    if ((err as FirestoreError)?.code === "not-found") return;
    throw toFriendlyError(err);
  }
}

/** One day's wellness completion — physical exercise and brain activity, tracked independently. */
export interface WellnessDayCompletion {
  physical: boolean;
  brain: boolean;
}

export interface WellnessState {
  mobility?: string;
  /** Keyed by "yyyy-mm-dd". */
  completions: Record<string, WellnessDayCompletion>;
  /** Keyed by "yyyy-mm-dd". */
  moods: Record<string, string>;
}

/**
 * Cloud-synced wellness data (Priority 2: "Synchronize... Wellness
 * progress"). A single doc per user (users/{uid}/wellness/state)
 * rather than one doc per day — completions/moods are small, bounded
 * (trimmed to 60 days client-side), and read/written together, so one
 * doc avoids the extra round trips a doc-per-day design would need for
 * something this small.
 */
export async function getWellnessState(uid: string): Promise<WellnessState | null> {
  try {
    const snap = await getDoc(doc(firestore, "users", uid, "wellness", "state"));
    return snap.exists() ? (snap.data() as WellnessState) : null;
  } catch (err) {
    throw toFriendlyError(err);
  }
}

export async function updateWellnessState(uid: string, changes: Partial<WellnessState>): Promise<void> {
  try {
    await setDoc(doc(firestore, "users", uid, "wellness", "state"), changes, { merge: true });
  } catch (err) {
    throw toFriendlyError(err);
  }
}

/** Accessible from Settings — for first responders or a caregiver in an actual emergency, never used elsewhere in the app's own logic. */
export interface EmergencyProfile {
  bloodGroup?: string;
  allergies?: string;
  conditions?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  primaryDoctorName?: string;
  primaryDoctorPhone?: string;
  insuranceProvider?: string;
  insurancePolicyNumber?: string;
}

export async function getEmergencyProfile(uid: string): Promise<EmergencyProfile | null> {
  try {
    const snap = await getDoc(doc(firestore, "users", uid, "emergency", "profile"));
    return snap.exists() ? (snap.data() as EmergencyProfile) : null;
  } catch (err) {
    throw toFriendlyError(err);
  }
}

export async function updateEmergencyProfile(uid: string, changes: Partial<EmergencyProfile>): Promise<void> {
  try {
    // Onboarding's emergency step sends fields as `|| undefined` when
    // left empty — the Firestore SDK rejects setDoc() with an
    // `undefined` field value, so without this sanitization that save
    // path silently threw (and was caught as "non-fatal", losing the
    // user's data). removeUndefined (undefined -> null) matches the
    // convention used by the medicine/appointment writes above.
    await setDoc(doc(firestore, "users", uid, "emergency", "profile"), removeUndefined(changes), {
      merge: true,
    });
  } catch (err) {
    throw toFriendlyError(err);
  }
}
/**
 * Persists the currently-computed schedule so it's available beyond
 * this device — both for Priority 2's "Synchronize... Medication
 * schedules" and because it's the only place a server-side Cloud
 * Function (firebase-functions/src/index.ts, for caregiver missed-
 * dose alerts) can read actual dose times from; the schedule is
 * otherwise computed client-side and never durably stored anywhere
 * else. Overwrites wholesale each time (see refreshSchedule() in
 * lib/stores/medication-store.ts, which calls this right after
 * recomputing it) rather than diffed — the whole schedule is small and
 * always recomputed together, so there's no benefit to partial writes.
 */
export async function saveSchedule(uid: string, schedule: MedicationSchedule[]): Promise<void> {
  try {
    // The IANA zone name (e.g. "America/New_York") this device is
    // currently in — the ONLY per-user timezone signal medora-backend's
    // missed-dose cron job has access to (see
    // src/app/api/cron/missed-dose-check/route.ts), since `slot.time`
    // strings are bare "HH:MM" wall-clock values with no zone attached.
    // Refreshed on every schedule save, so a traveling user's alerts
    // follow their most recent device timezone, not wherever they were
    // when they first set up a medicine.
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    await setDoc(doc(firestore, "users", uid, "schedule", "current"), { entries: schedule, timezone });
  } catch (err) {
    throw toFriendlyError(err);
  }
}

export async function getSchedule(uid: string): Promise<MedicationSchedule[]> {
  try {
    const snap = await getDoc(doc(firestore, "users", uid, "schedule", "current"));
    return snap.exists() ? ((snap.data().entries ?? []) as MedicationSchedule[]) : [];
  } catch (err) {
    throw toFriendlyError(err);
  }
}

/** One person this caregiver has accepted access to — enough to identify who they are and what's shared. */
export interface CaregiverAssignment {
  /** The care recipient's uid — used to read their shared data below. */
  careRecipientUid: string;
  careRecipientName: string;
  permissions: CaregiverPermissions;
  relationshipType: RelationshipType;
  /** e.g. "Father" — only meaningful for relationshipType "family_member". */
  relationshipLabel: string;
}

/**
 * Finds every person who has this caregiver's uid on an ACCEPTED
 * caregiver record — a real cross-account query (Firestore
 * `collectionGroup`), not a guess. Requires two things deployed on the
 * Firebase project (see firestore.rules and firestore.indexes.json in
 * this delivery): a security rule allowing a caregiver to read
 * `caregivers` subcollection entries where the entry's own
 * `caregiverUid` matches their auth uid, and a collectionGroup index
 * on `caregivers.caregiverUid` (Firestore will throw a
 * failed-precondition error with a direct console link to create it if
 * it's missing — surfaced honestly via toFriendlyError, not swallowed).
 */
export async function getCaregiverAssignments(caregiverUid: string): Promise<CaregiverAssignment[]> {
  try {
    const q = query(collectionGroup(firestore, "caregivers"), where("caregiverUid", "==", caregiverUid));
    const snap = await getDocs(q);

    const assignments: CaregiverAssignment[] = [];
    for (const docSnap of snap.docs) {
      const careRecipientUid = docSnap.ref.parent.parent?.id;
      if (!careRecipientUid) continue;
      const data = docSnap.data() as Caregiver;

      const profile = await getUserProfile(careRecipientUid).catch(() => null);
      assignments.push({
        careRecipientUid,
        careRecipientName: profile?.displayName || "Medora user",
        permissions: data.permissions,
        relationshipType: resolveRelationshipType(data),
        relationshipLabel: data.relationship || "",
      });
    }
    return assignments;
  } catch (err) {
    throw toFriendlyError(err);
  }
}
