import { View, Text, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { HeartPulse, HeartHandshake, Stethoscope, ShieldCheck } from 'lucide-react-native';

import { useIsDeveloper } from '@/lib/hooks/use-developer-status';
import { ROLE_COPY } from '@/lib/types/roles';
import { Card, EmptyState } from '@/components/ui';
import { DeveloperRoleSwitcher } from '@/components/developer-role-switcher';

const ROLE_EXPLANATIONS = [
  {
    role: 'patient' as const,
    icon: HeartPulse,
    detail:
      "The default experience: scanning and tracking your own prescriptions, a daily medication schedule, reminders, and an emergency profile.",
  },
  {
    role: 'family_member' as const,
    icon: HeartHandshake,
    detail:
      "Everything a patient has, plus the ability to be invited into a relative's care circle and see the specific information they've chosen to share.",
  },
  {
    role: 'caregiver' as const,
    icon: Stethoscope,
    detail:
      "A professional caregiver's own medicine tracking is hidden — the primary experience is the caregiver dashboard, managing the patients who've granted access.",
  },
];

/**
 * A self-contained explainer + role switcher for Google Play
 * reviewers signed in on the whitelisted developer/reviewer account —
 * lets one account demonstrate all three roles Medora supports
 * instead of requiring three separate test accounts. Reachable from
 * Settings' Developer Tools panel, which itself only ever renders for
 * a whitelisted account — but this screen independently re-checks the
 * same status (useIsDeveloper(), backed by medora-backend's real
 * whitelist) rather than trusting that it was only ever reached
 * through that link, since a direct deep link would skip it.
 */
export default function ReviewerModeScreen() {
  const isDeveloper = useIsDeveloper();

  return (
    <SafeAreaView className="flex-1 bg-canvas" edges={['left', 'right', 'bottom']}>
      <ScrollView className="flex-1 px-5" contentContainerClassName="pb-16" showsVerticalScrollIndicator={false}>
        {!isDeveloper ? (
          <View className="pt-16">
            <EmptyState
              icon={ShieldCheck}
              title="Not available"
              message="This screen is only available on a whitelisted developer/reviewer account."
            />
          </View>
        ) : (
          <>
            <View className="mt-6">
              <Text className="text-[22px] font-bold tracking-tight text-neutral-900">Reviewer Mode</Text>
              <Text className="mt-2 text-[14px] leading-5 text-neutral-600">
                Medora has three account roles. This account can switch between all of them — no
                separate accounts needed to review each experience. Switching takes effect
                immediately and never affects your data.
              </Text>
            </View>

            <View className="mt-5 gap-3">
              {ROLE_EXPLANATIONS.map(({ role, icon: Icon, detail }) => (
                <Card key={role}>
                  <View className="flex-row items-start gap-3">
                    <View className="h-10 w-10 items-center justify-center rounded-full bg-neutral-900/5">
                      <Icon size={19} color="#171717" />
                    </View>
                    <View className="flex-1">
                      <Text className="text-[15px] font-semibold text-neutral-900">{ROLE_COPY[role].title}</Text>
                      <Text className="mt-1 text-[13px] leading-5 text-neutral-600">{detail}</Text>
                    </View>
                  </View>
                </Card>
              ))}
            </View>

            <View className="mt-6">
              <Text className="text-[13px] font-medium uppercase tracking-wide text-neutral-500">
                Switch active role
              </Text>
              <View className="mt-3">
                <DeveloperRoleSwitcher />
              </View>
            </View>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
