import {
  doc,
  setDoc,
  getDoc,
  collection,
  query,
  where,
  getDocs,
  serverTimestamp,
  Timestamp,
} from "firebase/firestore";
import * as Crypto from "expo-crypto";
import { firestore } from "./config";
import {
  findUserByEmail,
  addCaregiver,
  getCaregivers,
  DEFAULT_CAREGIVER_PERMISSIONS,
  DEFAULT_PROFESSIONAL_CAREGIVER_PERMISSIONS,
  type CaregiverPermissions,
} from "./firestore";
import type { RelationshipType } from "@/lib/types/roles";
import { sendInvitationEmail, acceptInvitationViaBackend, notifyRelationshipEvent } from "@/lib/api/invitationsBackend";

export type InvitationStatus = "pending" | "accepted" | "declined" | "revoked";

/**
 * Which side started this relationship request:
 *  - "patient_initiated": the patient invited someone by email (Family
 *    screen's "Invite" button) — the classic flow.
 *  - "linked_user_initiated": a family member/caregiver, having created
 *    their own account first, asked to connect to a patient by email
 *    (the "connect to a patient" screen) — the patient must approve.
 * Both directions share one collection and one lifecycle so there is a
 * single source of truth for "is there a pending/active relationship
 * between these two people", rather than two parallel systems.
 */
export type InvitationDirection = "patient_initiated" | "linked_user_initiated";

export interface CaregiverInvitation {
  id: string;
  direction: InvitationDirection;
  patientUid: string;
  patientName: string;
  patientEmail: string;
  /** Filled in at creation time if the person already has a Medora account (looked up by email), or once they sign up / are identified — this is what getCaregiverAssignments()-style lookups and hijack-protection checks key off. */
  linkedUid?: string;
  linkedEmail: string;
  linkedName: string;
  relationshipType: RelationshipType;
  /** e.g. "Father", or a professional title — free text, family-facing only. */
  relationshipLabel: string;
  permissions: CaregiverPermissions;
  status: InvitationStatus;
  createdAt: Timestamp | null;
  respondedAt?: Timestamp | null;
  /** Invitations older than this can no longer be accepted — enforced both here and in firestore.rules. */
  expiresAt: Timestamp | null;
  /**
   * Set by medora-backend's POST /api/invitations/send-email after
   * attempting delivery — only meaningful when the invitee had no
   * existing account (that's the only case that sends an email at
   * all). Absent until that route has run once. "sent_test_sender"
   * means it was delivered but from Resend's shared
   * onboarding@resend.dev address because RESEND_FROM_EMAIL hasn't
   * been configured with a verified production sender yet — distinct
   * from "sent" so a misconfigured deployment stays observable rather
   * than looking production-ready.
   */
  emailStatus?: "sent" | "sent_test_sender" | "failed";
}

/** Raw legacy shape (pre-3-role-system) — every field this collection could ever have held before this delivery. */
interface LegacyInvitationDoc {
  inviterUid?: string;
  inviterName?: string;
  inviterEmail?: string;
  caregiverEmail?: string;
  caregiverName?: string;
  relationship?: string;
  caregiverUid?: string;
}

const INVITATION_VALIDITY_DAYS = 30;

function expiryTimestamp(from: Date = new Date()): Timestamp {
  const expires = new Date(from);
  expires.setDate(expires.getDate() + INVITATION_VALIDITY_DAYS);
  return Timestamp.fromDate(expires);
}

/**
 * Firestore's client SDK throws ("Unsupported field value: undefined")
 * rather than silently accepting one — `setDoc()` calls below must
 * never receive a plain `undefined`, which is exactly what
 * `existingAccount?.uid` produces for a not-yet-a-Medora-user
 * invitee (the ENTIRE point of this feature: you must be able to
 * invite someone with no account yet). Nulling it out — a real,
 * deliberate "no account linked yet" representation Firestore
 * happily stores — is what fixes that crash without requiring an
 * account to exist up front.
 */
function nullifyUndefined<T extends Record<string, unknown>>(value: T): T {
  const result = { ...value };
  for (const key of Object.keys(result)) {
    if (result[key] === undefined) (result as Record<string, unknown>)[key] = null;
  }
  return result;
}

/**
 * Normalizes any document in `caregiverInvitations` — old (pre-roles)
 * or new — into the current CaregiverInvitation shape, so every reader
 * only ever has to deal with one set of field names. Old documents
 * (no `direction` field) were always patient-initiated family invites,
 * the only kind the original system supported — that mapping is exact,
 * not a guess.
 */
function normalizeInvitation(id: string, raw: Record<string, unknown>): CaregiverInvitation {
  const legacy = raw as LegacyInvitationDoc;
  const isLegacy = !("direction" in raw);

  if (isLegacy) {
    return {
      id,
      direction: "patient_initiated",
      patientUid: legacy.inviterUid ?? "",
      patientName: legacy.inviterName ?? "",
      patientEmail: legacy.inviterEmail ?? "",
      linkedUid: legacy.caregiverUid,
      linkedEmail: legacy.caregiverEmail ?? "",
      linkedName: legacy.caregiverName ?? "",
      relationshipType: "family_member",
      relationshipLabel: legacy.relationship ?? "",
      permissions: raw.permissions as CaregiverPermissions,
      status: (raw.status as InvitationStatus) ?? "pending",
      createdAt: (raw.createdAt as Timestamp) ?? null,
      respondedAt: raw.respondedAt as Timestamp | undefined,
      // Legacy invitations predate expiry — treat as far-future rather
      // than retroactively expiring something already relied upon.
      expiresAt: null,
      emailStatus: raw.emailStatus as "sent" | "sent_test_sender" | "failed" | undefined,
    };
  }

  return {
    id,
    direction: raw.direction as InvitationDirection,
    patientUid: raw.patientUid as string,
    patientName: raw.patientName as string,
    patientEmail: raw.patientEmail as string,
    linkedUid: raw.linkedUid as string | undefined,
    linkedEmail: raw.linkedEmail as string,
    linkedName: raw.linkedName as string,
    relationshipType: raw.relationshipType as RelationshipType,
    relationshipLabel: (raw.relationshipLabel as string) ?? "",
    permissions: raw.permissions as CaregiverPermissions,
    status: raw.status as InvitationStatus,
    createdAt: (raw.createdAt as Timestamp) ?? null,
    respondedAt: raw.respondedAt as Timestamp | undefined,
    expiresAt: (raw.expiresAt as Timestamp) ?? null,
    emailStatus: raw.emailStatus as "sent" | "failed" | undefined,
  };
}

function isExpired(invitation: CaregiverInvitation): boolean {
  if (!invitation.expiresAt) return false;
  return invitation.expiresAt.toMillis() < Date.now();
}

/**
 * True if there's already a pending invitation between this patient/
 * linked-person pair — prevents duplicate invites/requests (Part 28).
 * Callable by either side: the query filters on `linkedEmail`, which
 * firestore.rules requires to equal the caller's own auth email for a
 * non-patient caller (see isInvitationLinkedParty), and on `patientUid`
 * for a patient caller — either way the caller only ever queries
 * documents firestore.rules already lets them read.
 */
async function hasPendingInvitation(patientUid: string, linkedEmail: string): Promise<boolean> {
  const normalizedEmail = linkedEmail.trim().toLowerCase();
  const pendingQuery = query(
    collection(firestore, "caregiverInvitations"),
    where("patientUid", "==", patientUid),
    where("linkedEmail", "==", normalizedEmail),
    where("status", "==", "pending")
  );
  const snap = await getDocs(pendingQuery);
  return !snap.empty;
}

/**
 * True if the given uid already has an ACTIVE accepted relationship
 * with this patient. Only safe to call as the patient (full list read
 * of their own caregivers collection) or as the linked person checking
 * their OWN doc by id — never a broad, unfiltered read of someone
 * else's caregiver list by a third party, which firestore.rules would
 * reject anyway.
 */
async function hasActiveRelationshipAsPatient(patientUid: string, linkedEmail: string): Promise<boolean> {
  const normalizedEmail = linkedEmail.trim().toLowerCase();
  const activeCaregivers = await getCaregivers(patientUid);
  return activeCaregivers.some((c) => (c.email ?? "").trim().toLowerCase() === normalizedEmail);
}

async function hasActiveRelationshipAsLinkedUser(patientUid: string, ownUid: string): Promise<boolean> {
  const snap = await getDoc(doc(firestore, "users", patientUid, "caregivers", ownUid));
  return snap.exists();
}

/**
 * CASE A/B from the patient side: the patient invites someone by
 * email. Looks up whether that email belongs to an existing Medora
 * account (a real Firestore read, not a guess); either way a durable
 * invitation document is created. Once it exists, medora-backend is
 * called to do whatever privileged follow-up the case needs — a real
 * transactional email (case B, no account) or a push notification
 * (case A, already has an account) — see
 * lib/api/invitationsBackend.ts. That work happens server-side (never
 * a Firestore trigger, since this project stays on the free Spark
 * plan, not Blaze) but is still KICKED OFF by this client call; if it
 * fails, the invitation document itself is already durably created
 * and visible to both sides regardless.
 */
export async function sendCaregiverInvitation(
  patient: { uid: string; name: string; email: string },
  linkedEmail: string,
  linkedName: string,
  relationshipType: RelationshipType,
  relationshipLabel: string,
  permissions: CaregiverPermissions
): Promise<CaregiverInvitation> {
  const normalizedEmail = linkedEmail.trim().toLowerCase();

  if (normalizedEmail === patient.email.trim().toLowerCase()) {
    throw new Error("You can't invite yourself.");
  }
  const [pending, active] = await Promise.all([
    hasPendingInvitation(patient.uid, normalizedEmail),
    hasActiveRelationshipAsPatient(patient.uid, normalizedEmail),
  ]);
  if (pending || active) {
    throw new Error("There's already a pending invitation or active relationship with this person.");
  }

  const existingAccount = await findUserByEmail(normalizedEmail);
  const id = Crypto.randomUUID();
  const now = new Date();

  const invitation: Omit<CaregiverInvitation, "createdAt" | "expiresAt"> = {
    id,
    direction: "patient_initiated",
    patientUid: patient.uid,
    patientName: patient.name,
    patientEmail: patient.email,
    linkedUid: existingAccount?.uid,
    linkedEmail: normalizedEmail,
    linkedName: linkedName.trim(),
    relationshipType,
    relationshipLabel: relationshipLabel.trim(),
    permissions,
    status: "pending",
  };

  await setDoc(doc(firestore, "caregiverInvitations", id), {
    ...nullifyUndefined(invitation),
    createdAt: serverTimestamp(),
    expiresAt: expiryTimestamp(now),
  });

  // Best-effort — the invitation document is already durably created
  // above regardless of whether this succeeds; a network hiccup here
  // shouldn't make "Send Invitation" look like it failed. The
  // recipient can still be found via "My Invitations" even if this
  // particular call fails.
  if (existingAccount) {
    notifyRelationshipEvent(id, "created").catch(() => {});
  } else {
    sendInvitationEmail(id).catch(() => {});
  }

  return { ...invitation, createdAt: null, expiresAt: expiryTimestamp(now) };
}

export class PatientNotFoundError extends Error {
  constructor() {
    super("We couldn't find a Medora patient account with that email address. Check the email or ask the patient to create a Medora account first.");
    this.name = "PatientNotFoundError";
  }
}

/**
 * Direct family-member/caregiver-initiated connection request (Parts
 * 8/9): the requester already has their own account and asks to
 * connect to a patient by email. Critically, if no account exists for
 * that email, this throws PatientNotFoundError WITHOUT creating any
 * invitation, sending any email, or granting any access — there is
 * nothing to notify and no patient to attach a pending request to.
 */
export async function requestPatientConnection(
  requester: { uid: string; name: string; email: string },
  relationshipType: RelationshipType,
  relationshipLabel: string,
  patientEmail: string
): Promise<CaregiverInvitation> {
  const normalizedEmail = patientEmail.trim().toLowerCase();

  if (normalizedEmail === requester.email.trim().toLowerCase()) {
    throw new Error("You can't request access to your own account.");
  }

  const patientAccount = await findUserByEmail(normalizedEmail);
  if (!patientAccount) throw new PatientNotFoundError();

  const [pending, active] = await Promise.all([
    hasPendingInvitation(patientAccount.uid, requester.email),
    hasActiveRelationshipAsLinkedUser(patientAccount.uid, requester.uid),
  ]);
  if (pending || active) {
    throw new Error("You already have a pending request or active connection with this patient.");
  }

  const id = Crypto.randomUUID();
  const now = new Date();

  const invitation: Omit<CaregiverInvitation, "createdAt" | "expiresAt"> = {
    id,
    direction: "linked_user_initiated",
    patientUid: patientAccount.uid,
    patientName: patientAccount.displayName,
    patientEmail: normalizedEmail,
    linkedUid: requester.uid,
    linkedEmail: requester.email.trim().toLowerCase(),
    linkedName: requester.name,
    relationshipType,
    relationshipLabel: relationshipLabel.trim(),
    permissions: relationshipType === "caregiver"
      ? DEFAULT_PROFESSIONAL_CAREGIVER_PERMISSIONS
      : DEFAULT_CAREGIVER_PERMISSIONS,
    status: "pending",
  };

  await setDoc(doc(firestore, "caregiverInvitations", id), {
    ...nullifyUndefined(invitation),
    createdAt: serverTimestamp(),
    expiresAt: expiryTimestamp(now),
  });

  // Best-effort push to the patient — see the equivalent comment in
  // sendCaregiverInvitation above.
  notifyRelationshipEvent(id, "created").catch(() => {});

  return { ...invitation, createdAt: null, expiresAt: expiryTimestamp(now) };
}

/** Every invitation this person has sent as the patient, regardless of status — for the Family screen's "sent invitations" list. */
export async function getInvitationsSentByMe(uid: string): Promise<CaregiverInvitation[]> {
  const [byNewField, byLegacyField] = await Promise.all([
    getDocs(query(collection(firestore, "caregiverInvitations"), where("patientUid", "==", uid))),
    getDocs(query(collection(firestore, "caregiverInvitations"), where("inviterUid", "==", uid))),
  ]);
  const seen = new Set<string>();
  const results: CaregiverInvitation[] = [];
  for (const d of [...byNewField.docs, ...byLegacyField.docs]) {
    if (seen.has(d.id)) continue;
    seen.add(d.id);
    results.push(normalizeInvitation(d.id, d.data()));
  }
  return results;
}

/** Every connection request this account has sent as a family member/caregiver asking to connect to a patient, regardless of status — for the "Connect to a Patient" screen's own request-status list. */
export async function getMyOutgoingConnectionRequests(uid: string): Promise<CaregiverInvitation[]> {
  const q = query(
    collection(firestore, "caregiverInvitations"),
    where("linkedUid", "==", uid),
    where("direction", "==", "linked_user_initiated")
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => normalizeInvitation(d.id, d.data()));
}

/** Pending connection requests from family members/caregivers directed at this patient, awaiting the patient's approval (Part 10). */
export async function getIncomingConnectionRequests(patientUid: string): Promise<CaregiverInvitation[]> {
  const q = query(
    collection(firestore, "caregiverInvitations"),
    where("patientUid", "==", patientUid),
    where("direction", "==", "linked_user_initiated"),
    where("status", "==", "pending")
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => normalizeInvitation(d.id, d.data()));
}

/** Pending patient-initiated invitations addressed to this email — checked right after signup/login, and from "My Invitations". */
export async function getPendingInvitationsForEmail(email: string): Promise<CaregiverInvitation[]> {
  const normalizedEmail = email.trim().toLowerCase();

  const [byNewField, byLegacyField] = await Promise.all([
    getDocs(
      query(
        collection(firestore, "caregiverInvitations"),
        where("linkedEmail", "==", normalizedEmail),
        where("direction", "==", "patient_initiated"),
        where("status", "==", "pending")
      )
    ),
    getDocs(
      query(
        collection(firestore, "caregiverInvitations"),
        where("caregiverEmail", "==", normalizedEmail),
        where("status", "==", "pending")
      )
    ),
  ]);

  const seen = new Set<string>();
  const results: CaregiverInvitation[] = [];
  for (const d of [...byNewField.docs, ...byLegacyField.docs]) {
    if (seen.has(d.id)) continue;
    seen.add(d.id);
    const invitation = normalizeInvitation(d.id, d.data());
    if (!isExpired(invitation)) results.push(invitation);
  }
  return results;
}

/** Fetches and normalizes a single invitation by id — used by the /invite/[id] deep-link screen. */
export async function getInvitationById(invitationId: string): Promise<CaregiverInvitation | null> {
  const snap = await getDoc(doc(firestore, "caregiverInvitations", invitationId));
  if (!snap.exists()) return null;
  return normalizeInvitation(snap.id, snap.data());
}

async function createActiveRelationship(invitation: CaregiverInvitation, linkedUid: string): Promise<void> {
  await addCaregiver(invitation.patientUid, {
    // The record's own document id IS the linked person's uid — this is
    // what lets firestore.rules grant read access to "medicines/
    // appointments/etc. under this patient" via a single, cheap
    // get(.../caregivers/$(request.auth.uid)) check. Using linkedUid as
    // the doc id also makes acceptance idempotent: calling this twice
    // (e.g. a double-tap) overwrites the same doc rather than creating
    // a duplicate relationship.
    id: linkedUid,
    name: invitation.linkedName,
    relationship: invitation.relationshipLabel,
    relationshipType: invitation.relationshipType,
    email: invitation.linkedEmail,
    permissions: invitation.permissions,
    caregiverUid: linkedUid,
  });
}

/**
 * The invitee accepts a patient-initiated invitation. This is a
 * backend call, not a direct Firestore write: the accepting party is
 * never the patient, so firestore.rules' `allow write: if
 * isOwner(uid)` on `users/{patientUid}/caregivers/{acceptingUid}`
 * (rightly) refuses a non-owner write no matter what this client
 * claims. medora-backend's POST /api/invitations/accept verifies the
 * caller's real Firebase ID token (never a client-supplied uid),
 * confirms the invitation's addressed email matches that token's own
 * email (Part 7's anti-hijacking requirement), and then atomically
 * creates the relationship record and marks the invitation accepted —
 * see that route for the full validation. Previously this same
 * privileged step ran in a Firebase Cloud Function; it moved here so
 * Medora doesn't require the paid Blaze plan to deploy anything.
 */
export async function acceptCaregiverInvitation(invitationId: string): Promise<void> {
  await acceptInvitationViaBackend(invitationId);
}

/** The patient approves a connection request that a family member/caregiver initiated themselves (Part 10). `patientUid` must be the authenticated caller. */
export async function approveConnectionRequest(invitationId: string, patientUid: string): Promise<void> {
  const invitation = await getInvitationById(invitationId);
  if (!invitation) throw new Error("This request no longer exists.");
  if (invitation.status !== "pending") throw new Error("This request has already been responded to.");
  if (invitation.direction !== "linked_user_initiated") {
    throw new Error("This invitation must be accepted by the invitee, not approved here.");
  }
  if (invitation.patientUid !== patientUid) {
    throw new Error("You're not the patient this request was sent to.");
  }
  if (!invitation.linkedUid) throw new Error("This request is missing the requester's account.");

  await createActiveRelationship(invitation, invitation.linkedUid);

  await setDoc(
    doc(firestore, "caregiverInvitations", invitationId),
    { status: "accepted", respondedAt: serverTimestamp() },
    { merge: true }
  );

  // Best-effort push to the requester — the relationship is already
  // active above regardless of whether this succeeds.
  notifyRelationshipEvent(invitationId, "accepted").catch(() => {});
}

/** Declines a pending invitation/request from either side — who's allowed to call this for a given document is enforced by firestore.rules. */
export async function declineCaregiverInvitation(invitationId: string): Promise<void> {
  await setDoc(
    doc(firestore, "caregiverInvitations", invitationId),
    { status: "declined", respondedAt: serverTimestamp() },
    { merge: true }
  );

  notifyRelationshipEvent(invitationId, "declined").catch(() => {});
}

/** The patient cancels an invitation/request they haven't heard back on yet. */
export async function cancelInvitation(invitationId: string): Promise<void> {
  await setDoc(
    doc(firestore, "caregiverInvitations", invitationId),
    { status: "revoked", respondedAt: serverTimestamp() },
    { merge: true }
  );
}
