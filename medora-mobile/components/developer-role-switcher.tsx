import { useState } from 'react';
import { View, Text, Pressable, ActivityIndicator } from 'react-native';
import { HeartHandshake, Stethoscope, HeartPulse, Check } from 'lucide-react-native';

import { useAuthStore, useUserRole } from '@/lib/stores/auth-store';
import { switchDeveloperRole } from '@/lib/api/developer';
import { ROLE_COPY, type UserRole } from '@/lib/types/roles';
import { ErrorBanner } from '@/components/ui';

const ROLE_OPTIONS: { role: UserRole; icon: typeof HeartPulse }[] = [
  { role: 'patient', icon: HeartPulse },
  { role: 'family_member', icon: HeartHandshake },
  { role: 'caregiver', icon: Stethoscope },
];

/**
 * The actual role-switching control — shared by Settings' Developer
 * Tools panel and the Reviewer Mode screen so the switching logic
 * (call the backend, then patch local state) exists exactly once.
 * Self-contained: reads the current role itself, owns its own
 * per-button loading/error state, and updates the shared auth store
 * on success so every screen reading useUserRole() (the tab bar,
 * Settings, etc.) reflects the new role immediately — no navigation
 * or app restart required.
 *
 * Rendering this at all is not what makes switching safe — only
 * showing it to accounts the backend has already confirmed are
 * developers (see useIsDeveloper()) keeps this from being reachable
 * by anyone else, and medora-backend independently re-checks the same
 * whitelist on every request regardless of what this component does.
 */
export function DeveloperRoleSwitcher() {
  const role = useUserRole();
  const patchProfile = useAuthStore((s) => s.patchProfile);
  const [switchingTo, setSwitchingTo] = useState<UserRole | null>(null);
  const [error, setError] = useState('');

  async function handleSwitch(next: UserRole) {
    if (next === role || switchingTo) return;
    setError('');
    setSwitchingTo(next);
    try {
      await switchDeveloperRole(next);
      patchProfile({ role: next });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not switch role. Please try again.');
    } finally {
      setSwitchingTo(null);
    }
  }

  return (
    <View className="gap-3">
      {ROLE_OPTIONS.map(({ role: r, icon: Icon }) => {
        const isActive = role === r;
        const isBusy = switchingTo === r;
        return (
          <Pressable
            key={r}
            disabled={isActive || switchingTo !== null}
            onPress={() => handleSwitch(r)}
            className={`flex-row items-center gap-3 rounded-2xl border px-4 py-4 ${
              isActive ? 'border-ink bg-neutral-900/5' : 'border-neutral-200 bg-white'
            } ${switchingTo !== null && !isBusy ? 'opacity-50' : ''}`}
          >
            <View className="h-10 w-10 items-center justify-center rounded-full bg-neutral-900/5">
              <Icon size={19} color="#171717" />
            </View>
            <View className="flex-1">
              <Text className="text-[15px] font-semibold text-neutral-900">{ROLE_COPY[r].title}</Text>
              <Text className="mt-0.5 text-[12.5px] text-neutral-500">{ROLE_COPY[r].subtitle}</Text>
            </View>
            {isBusy ? (
              <ActivityIndicator size="small" color="#171717" />
            ) : isActive ? (
              <View className="h-6 w-6 items-center justify-center rounded-full bg-ink">
                <Check size={14} color="white" strokeWidth={3} />
              </View>
            ) : null}
          </Pressable>
        );
      })}

      {error ? <ErrorBanner message={error} /> : null}
    </View>
  );
}
