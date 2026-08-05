import { apiClient, toApiError } from "./client";
import type { UserRole } from "@/lib/types/roles";

/**
 * Whether the signed-in account is on medora-backend's developer
 * whitelist (see src/lib/developerAccounts.ts there) — used purely to
 * decide whether to render Developer Tools / Reviewer Mode UI. This
 * is NOT the security boundary: the backend independently re-checks
 * the same whitelist on every switchDeveloperRole() call, using the
 * caller's verified token, not anything this function returns.
 *
 * Fails closed: any error (offline, backend down, not signed in)
 * resolves to false rather than throwing, so a network hiccup can
 * never make developer-only UI appear for someone who couldn't
 * actually be verified.
 */
export async function getDeveloperStatus(): Promise<boolean> {
  try {
    const { data } = await apiClient.get<{ isDeveloper: boolean }>("/api/developer/role");
    return data.isDeveloper;
  } catch {
    return false;
  }
}

/**
 * Switches the signed-in account's own role. Only ever succeeds for a
 * whitelisted developer/reviewer account — the backend enforces this
 * independently of whatever this app's UI happens to show; a
 * non-whitelisted caller gets a 403 here regardless of how this
 * function was reached. See medora-backend's
 * src/app/api/developer/role/route.ts for exactly what changes (only
 * the `role` field — everything else on the account is untouched).
 */
export async function switchDeveloperRole(role: UserRole): Promise<void> {
  try {
    await apiClient.post("/api/developer/role", { role });
  } catch (error) {
    throw toApiError(error);
  }
}
