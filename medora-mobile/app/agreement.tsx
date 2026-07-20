import { useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Timestamp } from 'firebase/firestore';
import { Check, FileText } from 'lucide-react-native';

import { markAgreedToTerms } from '@/lib/onboarding-storage';
import { useAuthStore } from '@/lib/stores/auth-store';
import { markTermsAcceptedInProfile } from '@/lib/firebase/firestore';
import { Button } from '@/components/ui';

/**
 * Runs AFTER account creation now (Part 1 of the auth/onboarding
 * rewrite) — acceptance is tied to a real account (Firestore
 * `termsAcceptedAt`, authoritative), not just a device-wide local
 * flag. That's the direct fix for the reported bug where an already-
 * onboarded, already-agreed account got shown this screen again after
 * local storage was cleared: a per-account Firestore field survives
 * that; a device-only flag never could.
 */
export default function AgreementScreen() {
  const user = useAuthStore((s) => s.user);
  const patchProfile = useAuthStore((s) => s.patchProfile);
  const [agreed, setAgreed] = useState(false);
  const [saving, setSaving] = useState(false);

  async function handleContinue() {
    if (!agreed || !user) return;
    setSaving(true);
    try {
      await markAgreedToTerms(); // fast local cache
      await markTermsAcceptedInProfile(user.uid).catch(() => {}); // authoritative
      patchProfile({ termsAcceptedAt: Timestamp.now() });
      router.replace('/walkthrough');
    } finally {
      setSaving(false);
    }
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

          <Button label={saving ? 'Saving...' : 'Continue'} loading={saving} onPress={handleContinue} disabled={!agreed} />
        </View>
      </View>
    </SafeAreaView>
  );
}
