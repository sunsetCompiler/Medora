import { useEffect, useState } from "react";
import { useAuthStore } from "@/lib/stores/auth-store";
import { getDeveloperStatus } from "@/lib/api/developer";

/**
 * Whether the signed-in account is on the developer/reviewer
 * whitelist — re-checked against the backend (the real source of
 * truth, see medora-backend's src/lib/developerAccounts.ts) on every
 * mount rather than assumed from anything cached locally. Starts
 * `false`, so Developer Tools / Reviewer Mode UI never flashes into
 * view before this resolves, and stays `false` for anyone not signed
 * in. Used by both the Settings screen's Developer Tools panel and
 * the Reviewer Mode screen, so it's shared here instead of duplicated
 * in both.
 */
export function useIsDeveloper(): boolean {
  const user = useAuthStore((s) => s.user);
  const [isDeveloper, setIsDeveloper] = useState(false);

  useEffect(() => {
    if (!user) {
      setIsDeveloper(false);
      return;
    }
    let cancelled = false;
    getDeveloperStatus().then((result) => {
      if (!cancelled) setIsDeveloper(result);
    });
    return () => {
      cancelled = true;
    };
  }, [user]);

  return isDeveloper;
}
