import { useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Check, FileText } from 'lucide-react-native';

import { markOnboardingComplete, markAgreedToTerms } from '@/lib/onboarding-storage';
import { Button } from '@/components/ui';

/**
 * The final onboarding step. Login is not reachable until the person
 * explicitly checks the agreement box and taps Continue — this is what
 * actually gates access, not just the presence of the Terms/Privacy
 * screens themselves.
 */
export default function AgreementScreen() {
  const [agreed, setAgreed] = useState(false);

  async function handleContinue() {
    if (!agreed) return;
    await markAgreedToTerms();
    await markOnboardingComplete();
    router.replace('/(auth)/login');
  }

  return (
    <SafeAreaView className="flex-1 bg-canvas">
      <View className="flex-1 justify-between px-7 pb-8 pt-10">
        <View className="items-center pt-6">
          <View className="h-20 w-20 items-center justify-center rounded-full bg-neutral-900/5">
            <FileText size={34} color="#171717" />
          </View>
          <Text className="mt-8 text-center text-[26px] font-bold tracking-tight text-neutral-900">
            Before you continue
          </Text>
          <Text className="mt-3 max-w-[300px] text-center text-[15px] leading-6 text-neutral-600">
            Please review how Medora works and how your data is handled.
          </Text>

          <View className="mt-6 w-full gap-3">
            <Pressable
              onPress={() => router.push('/terms')}
              className="flex-row items-center justify-between rounded-card bg-white px-4 py-4"
            >
              <Text className="text-[15px] font-medium text-neutral-900">Terms & Conditions</Text>
              <Text className="text-[13px] text-neutral-400">View</Text>
            </Pressable>
            <Pressable
              onPress={() => router.push('/privacy')}
              className="flex-row items-center justify-between rounded-card bg-white px-4 py-4"
            >
              <Text className="text-[15px] font-medium text-neutral-900">Privacy Policy</Text>
              <Text className="text-[13px] text-neutral-400">View</Text>
            </Pressable>
          </View>
        </View>

        <View className="gap-4">
          <Pressable
            onPress={() => setAgreed((v) => !v)}
            className="flex-row items-center gap-3"
            accessibilityRole="checkbox"
            accessibilityState={{ checked: agreed }}
          >
            <View
              className={`h-6 w-6 items-center justify-center rounded-md border-2 ${
                agreed ? 'border-ink bg-ink' : 'border-neutral-300 bg-white'
              }`}
            >
              {agreed && <Check size={15} color="white" strokeWidth={3} />}
            </View>
            <Text className="flex-1 text-[14px] leading-5 text-neutral-700">
              I agree to the Terms & Privacy Policy
            </Text>
          </Pressable>

          <Button label="Continue" onPress={handleContinue} disabled={!agreed} />
        </View>
      </View>
    </SafeAreaView>
  );
}
