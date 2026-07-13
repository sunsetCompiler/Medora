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
import { findUserByEmail, addCaregiver, type CaregiverPermissions } from "./firestore";

export type InvitationStatus = "pending" | "accepted" | "declined";

export interface CaregiverInvitation {
  id: string;
  inviterUid: string;
  inviterName: string;
  inviterEmail: string;
  caregiverEmail: string;
  caregiverName: string;
  relationship: string;
  permissions: CaregiverPermissions;
  status: InvitationStatus;
  /** Filled in once the invitee has (or gets) a Medora account — either at send time if they already had one, or when they accept. */
  caregiverUid?: string;
  createdAt: Timestamp | null;
  respondedAt?: Timestamp | null;
}

/**
 * Sends a real caregiver invitation: looks up whether the email
 * belongs to an existing Medora account (lib/firebase/firestore.ts's
 * findUserByEmail — a genuine Firestore lookup, not a guess), and
 * creates a durable invitation document either way. An invitation for
 * an email with no account yet simply has `caregiverUid` unset until
 * that person eventually signs up — see checkPendingInvitationsForEmail,
 * called right after signup, which is what "automatically show the
 * invitation" actually means: a real query run at the right moment,
 * not a simulated notification.
 */
export async function sendCaregiverInvitation(
  inviter: { uid: string; name: string; email: string },
  caregiverEmail: string,
  caregiverName: string,
  relationship: string,
  permissions: CaregiverPermissions
): Promise<CaregiverInvitation> {
  const normalizedEmail = caregiverEmail.trim().toLowerCase();
  const existingAccount = await findUserByEmail(normalizedEmail);

  const invitation: CaregiverInvitation = {
    id: Crypto.randomUUID(),
    inviterUid: inviter.uid,
    inviterName: inviter.name,
    inviterEmail: inviter.email,
    caregiverEmail: normalizedEmail,
    caregiverName: caregiverName.trim(),
    relationship: relationship.trim(),
    permissions,
    status: "pending",
    caregiverUid: existingAccount?.uid,
    createdAt: null,
  };

  await setDoc(doc(firestore, "caregiverInvitations", invitation.id), {
    ...invitation,
    createdAt: serverTimestamp(),
  });

  return invitation;
}

/** Every invitation this person has sent (as the care recipient), regardless of status — for the Family screen's "sent invitations" list. */
export async function getInvitationsSentByMe(uid: string): Promise<CaregiverInvitation[]> {
  const q = query(collection(firestore, "caregiverInvitations"), where("inviterUid", "==", uid));
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as CaregiverInvitation);
}

/** Pending invitations addressed to this email — checked right after signup/login so a real invitation actually surfaces, and from the "My Invitations" screen for a returning caregiver. */
export async function getPendingInvitationsForEmail(email: string): Promise<CaregiverInvitation[]> {
  const normalizedEmail = email.trim().toLowerCase();
  const q = query(
    collection(firestore, "caregiverInvitations"),
    where("caregiverEmail", "==", normalizedEmail),
    where("status", "==", "pending")
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as CaregiverInvitation);
}

/**
 * Accepting creates the real Caregiver record under the inviter's own
 * account (reusing addCaregiver — the exact same data model the
 * existing Family screen already reads from, so nothing about how
 * accepted caregivers are displayed needs to change) and marks the
 * invitation accepted with this caregiver's real uid attached, which
 * is what getCaregiverAssignments() later uses to find it.
 */
export async function acceptCaregiverInvitation(
  invitationId: string,
  caregiverUid: string
): Promise<void> {
  const ref = doc(firestore, "caregiverInvitations", invitationId);
  const snap = await getDoc(ref);
  if (!snap.exists()) throw new Error("This invitation no longer exists.");
  const invitation = snap.data() as CaregiverInvitation;

  await addCaregiver(invitation.inviterUid, {
    // The record's own document id IS the caregiver's uid — this is
    // what lets firestore.rules grant read access to "medicines/
    // appointments/etc. under this owner" via a single, cheap
    // get(.../caregivers/$(request.auth.uid)) check, rather than
    // needing a field-value query Firestore rules can't do at all.
    id: caregiverUid,
    name: invitation.caregiverName,
    relationship: invitation.relationship,
    email: invitation.caregiverEmail,
    permissions: invitation.permissions,
    caregiverUid,
  });

  await setDoc(
    ref,
    { status: "accepted", caregiverUid, respondedAt: serverTimestamp() },
    { merge: true }
  );
}

export async function declineCaregiverInvitation(invitationId: string): Promise<void> {
  await setDoc(
    doc(firestore, "caregiverInvitations", invitationId),
    { status: "declined", respondedAt: serverTimestamp() },
    { merge: true }
  );
}
