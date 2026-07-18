import { apiClient, toApiError } from "./client";
import { auth } from "@/lib/firebase/config";

/**
 * The trusted-server half of the family/caregiver invitation system —
 * calls into medora-backend for exactly the operations Firestore
 * security rules correctly refuse to let the mobile client perform
 * itself (sending email, activating a relationship the accepting
 * party doesn't own) or that need a server to originate at all
 * (push notifications). This replaced Firebase Cloud Functions
 * (Firestore triggers / a scheduled function), which require the paid
 * Blaze plan to deploy — Medora stays on the free Spark plan by
 * moving this into the existing medora-backend Next.js app instead.
 *
 * Every call attaches the signed-in user's real Firebase ID token;
 * medora-backend verifies it server-side and never trusts a
 * client-supplied uid for authorization (see medora-backend's
 * src/lib/auth/verifyRequest.ts).
 */

async function authHeaders(): Promise<Record<string, string>> {
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw new Error("You need to be signed in to do that.");
  return { Authorization: `Bearer ${token}` };
}

/** Sends the real invitation email for a patient-initiated invite to someone with no existing Medora account. A no-op (200 OK, skipped) if they already have an account — the backend itself checks this, the client doesn't need to. */
export async function sendInvitationEmail(invitationId: string): Promise<void> {
  await apiClient.post("/api/invitations/send-email", { invitationId }, { headers: await authHeaders() });
}

/**
 * Accepts a patient-initiated invitation via the backend, which
 * verifies the caller's identity/email match and atomically creates
 * the relationship record — the client can never do this write
 * itself (it isn't the patient), by design.
 */
export async function acceptInvitationViaBackend(invitationId: string): Promise<void> {
  try {
    await apiClient.post("/api/invitations/accept", { invitationId }, { headers: await authHeaders() });
  } catch (error) {
    throw toApiError(error);
  }
}

export type RelationshipNotifyEvent = "created" | "accepted" | "declined";

/** Best-effort push notification for a relationship-lifecycle event tied to an invitation document. Never blocks or throws into the caller — the underlying Firestore write already succeeded before this is called; a failed notification shouldn't make that look like a failure. */
export async function notifyRelationshipEvent(invitationId: string, event: RelationshipNotifyEvent): Promise<void> {
  try {
    await apiClient.post("/api/notifications/relationship-event", { invitationId, event }, { headers: await authHeaders() });
  } catch {
    // Best-effort — see doc comment above.
  }
}

/** Best-effort push notification that a patient just revoked someone's access. The revocation itself already happened via the patient's own direct, already-authorized Firestore delete — this call is notify-only. */
export async function notifyAccessRevoked(patientUid: string, linkedUid: string): Promise<void> {
  try {
    await apiClient.post(
      "/api/notifications/relationship-event",
      { patientUid, linkedUid, event: "access-revoked" },
      { headers: await authHeaders() }
    );
  } catch {
    // Best-effort — see doc comment above.
  }
}
