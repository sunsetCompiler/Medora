import "server-only";
import type { Timestamp } from "firebase-admin/firestore";

/**
 * Mirrors medora-mobile/lib/firebase/caregiverInvitations.ts's
 * CaregiverInvitation shape, including the same legacy-field fallback
 * (documents created before the three-role system used
 * inviterUid/inviterName/inviterEmail/caregiverEmail/caregiverName/
 * relationship/caregiverUid instead of the current field names) — the
 * backend must tolerate exactly what the client already tolerates, so
 * neither side silently disagrees about an old document's meaning.
 */
export interface InvitationDoc {
  direction?: "patient_initiated" | "linked_user_initiated";
  patientUid?: string;
  patientName?: string;
  patientEmail?: string;
  inviterUid?: string; // legacy
  inviterName?: string; // legacy
  inviterEmail?: string; // legacy
  linkedUid?: string;
  caregiverUid?: string; // legacy
  linkedEmail?: string;
  caregiverEmail?: string; // legacy
  linkedName?: string;
  caregiverName?: string; // legacy
  relationshipType?: "family_member" | "caregiver";
  relationshipLabel?: string;
  relationship?: string; // legacy
  permissions?: Record<string, boolean>;
  status?: "pending" | "accepted" | "declined" | "revoked";
  expiresAt?: Timestamp | null;
  emailStatus?: "sending" | "sent" | "sent_test_sender" | "failed";
  emailAttemptedAt?: string;
}

export function invPatientUid(inv: InvitationDoc): string | undefined {
  return inv.patientUid ?? inv.inviterUid;
}
export function invPatientName(inv: InvitationDoc): string {
  return inv.patientName ?? inv.inviterName ?? "A Medora user";
}
export function invPatientEmail(inv: InvitationDoc): string | undefined {
  return inv.patientEmail ?? inv.inviterEmail;
}
export function invLinkedUid(inv: InvitationDoc): string | undefined {
  return inv.linkedUid ?? inv.caregiverUid;
}
export function invLinkedEmail(inv: InvitationDoc): string | undefined {
  return inv.linkedEmail ?? inv.caregiverEmail;
}
export function invLinkedName(inv: InvitationDoc): string {
  return inv.linkedName ?? inv.caregiverName ?? "";
}
export function invRelationshipType(inv: InvitationDoc): "family_member" | "caregiver" {
  return inv.relationshipType ?? "family_member";
}
export function invRelationshipLabel(inv: InvitationDoc): string {
  return inv.relationshipLabel ?? inv.relationship ?? "";
}
export function invDirection(inv: InvitationDoc): "patient_initiated" | "linked_user_initiated" {
  return inv.direction ?? "patient_initiated";
}
export function invIsExpired(inv: InvitationDoc): boolean {
  if (!inv.expiresAt) return false;
  return inv.expiresAt.toDate().getTime() < Date.now();
}

/** True if `uid`/`email` is the invitation's linked party (invitee for a patient-initiated invite, requester for a linked-user-initiated request) — matched by uid OR email, same as firestore.rules' isInvitationLinkedParty(). */
export function isLinkedParty(inv: InvitationDoc, uid: string, email: string | null): boolean {
  if (invLinkedUid(inv) === uid) return true;
  const linkedEmail = invLinkedEmail(inv);
  return Boolean(email && linkedEmail && email.toLowerCase() === linkedEmail.toLowerCase());
}
