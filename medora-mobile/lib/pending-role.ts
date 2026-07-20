import AsyncStorage from "@react-native-async-storage/async-storage";
import type { UserRole } from "@/lib/types/roles";

const KEY = "medora-pending-role";

/**
 * Carries the role picked on app/role-selection.tsx (a PRE-AUTH
 * screen — there's no uid yet to write to Firestore) across the
 * sign-up boundary. app/(auth)/signup.tsx reads this once the account
 * actually exists and writes it to the new profile, then clears it.
 * If a person reaches signup with no drafted role at all (e.g. a deep
 * link straight to /(auth)/signup), signup falls back to "patient"
 * rather than blocking account creation on a missing draft.
 */
export async function setPendingRole(role: UserRole): Promise<void> {
  await AsyncStorage.setItem(KEY, role);
}

export async function getPendingRole(): Promise<UserRole | null> {
  const raw = await AsyncStorage.getItem(KEY);
  return raw === "patient" || raw === "family_member" || raw === "caregiver" ? raw : null;
}

export async function clearPendingRole(): Promise<void> {
  await AsyncStorage.removeItem(KEY);
}
