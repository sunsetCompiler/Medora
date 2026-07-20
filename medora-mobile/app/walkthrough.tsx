import { useState } from 'react';
import { View, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { ScanLine, LayoutList, BellRing } from 'lucide-react-native';

import { markWalkthroughSeen } from '@/lib/onboarding-storage';
import { useAuthStore } from '@/lib/stores/auth-store';
import { markWalkthroughSeenInProfile } from '@/lib/firebase/firestore';
import { Button } from '@/components/ui';

const STEPS = [
  {
    icon: ScanLine,
    title: 'Scan any prescription',
    description: 'Open the Upload tab any time to photograph a new prescription — Medora reads it for you.',
  },
  {
    icon: LayoutList,
    title: "Today's medicines, at a glance",
    description: "The Home tab shows everything you're due to take today, with your progress right at the top.",
  },
  {
    icon: BellRing,
    title: 'Reminders keep you on track',
    description: 'Enable reminders from the Home tab and Medora will notify you before and at each dose time.',
  },
];

/**
 * Shown exactly once, right after a person's first successful login —
 * gated in app/_layout.tsx via lib/onboarding-storage's walkthrough
 * flag. Purely orientational (3 steps max, per the brief) — no setup
 * actions happen here.
 */
export default function WalkthroughScreen() {
  const uid = useAuthStore((s) => s.user?.uid);
  const patchProfile = useAuthStore((s) => s.patchProfile);
  const [step, setStep] = useState(0);
  const isLast = step === STEPS.length - 1;
  const current = STEPS[step];

  async function finish() {
    if (uid) {
      await markWalkthroughSeen(uid); // fast local cache
      await markWalkthroughSeenInProfile(uid).catch(() => {}); // authoritative
      patchProfile({ hasSeenWalkthrough: true });
    }
    router.replace('/(tabs)');
  }

  async function handleNext() {
    if (isLast) {
      await finish();
      return;
    }
    setStep((s) => s + 1);
  }

  async function handleSkip() {
    await finish();
  }

  return (
    <SafeAreaView className="flex-1 bg-canvas">
      <View className="flex-1 justify-between px-7 pb-8 pt-10">
        <View className="items-center pt-10">
          <View className="h-20 w-20 items-center justify-center rounded-full bg-neutral-900/5">
            <current.icon size={36} color="#171717" />
          </View>
          <Text className="mt-8 text-center text-[26px] font-bold tracking-tight text-neutral-900">
            {current.title}
          </Text>
          <Text className="mt-3 max-w-[300px] text-center text-[15px] leading-6 text-neutral-600">
            {current.description}
          </Text>
        </View>

        <View>
          <View className="mb-6 flex-row items-center justify-center gap-1.5">
            {STEPS.map((s, i) => (
              <View
                key={s.title}
                className={`h-1.5 rounded-full ${
                  i === step ? 'w-6 bg-ink' : 'w-1.5 bg-neutral-300'
                }`}
              />
            ))}
          </View>
          <View className="gap-3">
            <Button label={isLast ? 'Get Started' : 'Next'} onPress={handleNext} />
            {!isLast && <Button label="Skip" variant="ghost" onPress={handleSkip} />}
          </View>
        </View>
      </View>
    </SafeAreaView>
  );
}
