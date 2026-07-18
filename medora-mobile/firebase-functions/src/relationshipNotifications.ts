/**
 * Push notifications for the relationship lifecycle (Part 25): an
 * invitation/request arriving, being accepted/declined, or access
 * being revoked. Each notification's `data` payload carries a
 * `screen` hint the app can use to deep-link straight to the relevant
 * in-app screen (My Invitations / Family & Caregivers) once tapped —
 * see lib/notifications/schedule-reminders.ts's response handler
 * pattern, which this follows.
 *
 * Deliberately sends no medical information in any notification body
 * (Part 26) — just who's involved and what happened.
 */

import { onDocumentWritten, onDocumentDeleted } from "firebase-functions/v2/firestore";
import { getFirestore } from "firebase-admin/firestore";
import { sendExpoPush } from "./expoPush";

interface InvitationDoc {
  direction?: "patient_initiated" | "linked_user_initiated";
  patientUid?: string;
  patientName?: string;
  inviterUid?: string; // legacy
  inviterName?: string; // legacy
  linkedUid?: string;
  caregiverUid?: string; // legacy
  linkedName?: string;
  caregiverName?: string; // legacy
  linkedEmail?: string;
  relationshipType?: "family_member" | "caregiver";
  relationshipLabel?: string;
  permissions?: Record<string, boolean>;
  status?: string;
}

function patientUidOf(inv: InvitationDoc): string | undefined {
  return inv.patientUid ?? inv.inviterUid;
}
function patientNameOf(inv: InvitationDoc): string {
  return inv.patientName ?? inv.inviterName ?? "A Medora user";
}
function linkedUidOf(inv: InvitationDoc): string | undefined {
  return inv.linkedUid ?? inv.caregiverUid;
}
function linkedNameOf(inv: InvitationDoc): string {
  return inv.linkedName ?? inv.caregiverName ?? "Someone";
}

async function pushTokenFor(uid: string): Promise<string | undefined> {
  const snap = await getFirestore().doc(`users/${uid}`).get();
  return snap.data()?.pushToken as string | undefined;
}

export const onInvitationWritten = onDocumentWritten(
  "caregiverInvitations/{invitationId}",
  async (event) => {
    const before = event.data?.before?.data() as InvitationDoc | undefined;
    const after = event.data?.after?.data() as InvitationDoc | undefined;
    if (!after) return; // deleted — nothing to notify

    const direction = after.direction ?? "patient_initiated";
    const patientUid = patientUidOf(after);
    const linkedUid = linkedUidOf(after);

    // Newly created.
    if (!before) {
      if (direction === "patient_initiated" && linkedUid) {
        const token = await pushTokenFor(linkedUid);
        if (token) {
          await sendExpoPush(
            token,
            "New Medora invitation",
            `${patientNameOf(after)} invited you to help with their care.`,
            { screen: "invitations" }
          );
        }
      } else if (direction === "linked_user_initiated" && patientUid) {
        const token = await pushTokenFor(patientUid);
        if (token) {
          await sendExpoPush(
            token,
            "New connection request",
            `${linkedNameOf(after)} says they're your family member/caregiver and would like access.`,
            { screen: "family" }
          );
        }
      }
      return;
    }

    // Status transition.
    if (before.status === "pending" && after.status && after.status !== "pending") {
      if (direction === "patient_initiated" && patientUid) {
        // The invitee's client can never write
        // users/{patientUid}/caregivers/{linkedUid} directly — they
        // aren't the patient, and firestore.rules rightly restricts
        // that path to the patient's own writes. This trusted server
        // context (Admin SDK bypasses security rules) is what actually
        // creates the relationship the moment acceptance is recorded —
        // see lib/firebase/caregiverInvitations.ts's
        // acceptCaregiverInvitation for the client half of this.
        if (after.status === "accepted" && linkedUid) {
          await getFirestore().doc(`users/${patientUid}/caregivers/${linkedUid}`).set({
            id: linkedUid,
            name: linkedNameOf(after),
            relationship: after.relationshipLabel ?? "",
            relationshipType: after.relationshipType ?? "family_member",
            email: after.linkedEmail ?? "",
            permissions: after.permissions ?? {},
            caregiverUid: linkedUid,
          });
        }

        const token = await pushTokenFor(patientUid);
        if (token && after.status === "accepted") {
          await sendExpoPush(token, "Invitation accepted", `${linkedNameOf(after)} accepted your invitation.`, { screen: "family" });
        } else if (token && after.status === "declined") {
          await sendExpoPush(token, "Invitation declined", `${linkedNameOf(after)} declined your invitation.`, { screen: "family" });
        }
      } else if (direction === "linked_user_initiated" && linkedUid) {
        const token = await pushTokenFor(linkedUid);
        if (token && after.status === "accepted") {
          await sendExpoPush(token, "Request approved", `${patientNameOf(after)} approved your request.`, { screen: "caregiver-dashboard" });
        } else if (token && after.status === "declined") {
          await sendExpoPush(token, "Request declined", `${patientNameOf(after)} declined your request.`, { screen: "connect-patient" });
        }
      }
    }
  }
);

/** Fires when a patient removes someone's access (family.tsx's "Remove Access" / useCaregiverStore.remove) — the record's deletion IS the revocation, so this is exactly the right moment to tell the affected person. */
export const onAccessRevoked = onDocumentDeleted(
  "users/{patientUid}/caregivers/{linkedUid}",
  async (event) => {
    const data = event.data?.data();
    if (!data) return;
    const linkedUid = event.params.linkedUid as string;

    const [token, patientSnap] = await Promise.all([
      pushTokenFor(linkedUid),
      getFirestore().doc(`users/${event.params.patientUid}`).get(),
    ]);
    if (!token) return;

    const patientName = (patientSnap.data()?.displayName as string) || "A Medora user";
    await sendExpoPush(token, "Access removed", `Your access to ${patientName}'s Medora information has been removed.`, {
      screen: "family",
    });
  }
);
