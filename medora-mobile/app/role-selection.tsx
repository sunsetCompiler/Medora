import { useEffect, useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { HeartHandshake, Stethoscope, HeartPulse } from 'lucide-react-native';

import { useAuthStore } from '@/lib/stores/auth-store';
import { updateUserProfileFields } from '@/lib/firebase/firestore';
import { setPendingRole } from '@/lib/pending-role';
import { getPendingInvite } from '@/lib/pending-invite';
import { markOnboardingComplete } from '@/lib/onboarding-storage';
import { ROLE_COPY, type UserRole } from '@/lib/types/roles';
import { Button, ErrorBanner } from '@/components/ui';

const ROLE_OPTIONS: { role: UserRole; icon: typeof HeartPulse }[] = [
  { role: 'patient', icon: HeartPulse },
  { role: 'family_member', icon: HeartHandshake },
  { role: 'caregiver', icon: Stethoscope },
];

/**
 * "Who am I?" — step 2 of first-time onboarding (Part 1 of the auth/
 * onboarding rewrite), reached BEFORE account creation so the role is
 * known up front rather than asked again after signing up.
 *
 * Also doubles as a POST-auth fallback for the one path that skips the
 * pre-auth chain entirely: Google sign-in creates a Firestore profile
 * immediately with no role, so a signed-in user with no role lands
 * here too (see app/_layout.tsx's bootstrap routing) — in that case
 * this writes directly to Firestore instead of drafting for signup.
 *
 * Skipped automatically if arriving via a patient's invitation link —
 * the invitation already answers "who am I" (family member/caregiver),
 * so asking again would be redundant and could even contradict it.
 */
export default function RoleSelectionScreen() {
  const user = useAuthStore((s) => s.user);
  const patchProfile = useAuthStore((s) => s.patchProfile);

  const [role, setRole] = useState<UserRole | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [checkedInvite, setCheckedInvite] = useState(false);

  useEffect(() => {
    if (user) {
      // Post-auth fallback: an invitation is handled entirely by
      // onboarding-profile.tsx's own pending-invite check once role is
      // set, so there's nothing to skip here for a signed-in user.
      setCheckedInvite(true);
      return;
    }
    getPendingInvite().then((invite) => {
      if (invite) {
        // The invitation already determined the role — skip straight
        // to account creation; onboarding-profile.tsx applies the
        // invitation's role once the account exists.
        router.replace('/(auth)/signup');
        return;
      }
      setCheckedInvite(true);
    });
  }, [user]);

  async function handleContinue() {
    if (!role) return;
    setSaving(true);
    setError('');
    try {
      if (user) {
        await updateUserProfileFields(user.uid, { role });
        patchProfile({ role });
        router.replace('/onboarding-profile');
      } else {
        await setPendingRole(role);
        // The device has now seen the full "what is Medora / who am
        // I" pre-auth intro — never show it again on this device, even
        // if this particular signup is abandoned partway through.
        await markOnboardingComplete();
        router.replace('/(auth)/signup');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save your role. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  if (!checkedInvite) return null;

  return (
    <SafeAreaView className="flex-1 bg-canvas">
      <View className="flex-1 justify-between px-7 pb-8 pt-10">
        <View className="items-center pt-6">
          <View className="h-20 w-20 items-center justify-center rounded-full bg-neutral-900/5">
            <HeartPulse size={34} color="#171717" />
          </View>
          <Text className="mt-8 text-center text-[26px] font-bold tracking-tight text-neutral-900">
            How will you use Medora?
          </Text>
          <Text className="mt-3 max-w-[300px] text-center text-[15px] leading-6 text-neutral-600">
            This helps Medora show you the right experience — you can&apos;t change this later, so
            pick what fits best.
          </Text>

          <View className="mt-8 w-full gap-3">
            {ROLE_OPTIONS.map(({ role: r, icon: Icon }) => (
              <Pressable
                key={r}
                onPress={() => setRole(r)}
                className={`flex-row items-center gap-3 rounded-2xl border px-4 py-4 ${
                  role === r ? 'border-ink bg-neutral-900/5' : 'border-neutral-200 bg-white'
                }`}
              >
                <View className="h-10 w-10 items-center justify-center rounded-full bg-neutral-900/5">
                  <Icon size={19} color="#171717" />
                </View>
                <View className="flex-1">
                  <Text className="text-[15px] font-semibold text-neutral-900">{ROLE_COPY[r].title}</Text>
                  <Text className="mt-0.5 text-[12.5px] text-neutral-500">{ROLE_COPY[r].subtitle}</Text>
                </View>
              </Pressable>
            ))}
          </View>

          {error ? (
            <View className="mt-4 w-full">
              <ErrorBanner message={error} />
            </View>
          ) : null}
        </View>

        <Button label={saving ? 'Saving...' : 'Continue'} loading={saving} disabled={!role} onPress={handleContinue} />
      </View>
    </SafeAreaView>
  );
}
