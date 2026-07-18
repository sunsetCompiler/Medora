import AsyncStorage from "@react-native-async-storage/async-storage";
import type { RelationshipType } from "@/lib/types/roles";

const KEY = "medora-pending-invite";

/**
 * Carries an invitation across the sign-up/sign-in boundary: someone
 * taps a `medoramobile://invite/{id}` link while signed out, we stash
 * just enough here to (a) skip the generic "how will you use Medora?"
 * question — the invitation already answers it — and (b) finish
 * accepting the invitation once they've authenticated. Never holds
 * anything sensitive (no medical data, just an id/role/display name),
 * consistent with the same privacy-minimization the invitation link
 * itself follows.
 */
export interface PendingInvite {
  invitationId: string;
  relationshipType: RelationshipType;
  patientName?: string;
}

export async function setPendingInvite(invite: PendingInvite): Promise<void> {
  await AsyncStorage.setItem(KEY, JSON.stringify(invite));
}

export async function getPendingInvite(): Promise<PendingInvite | null> {
  const raw = await AsyncStorage.getItem(KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as PendingInvite;
  } catch {
    return null;
  }
}

export async function clearPendingInvite(): Promise<void> {
  await AsyncStorage.removeItem(KEY);
}
