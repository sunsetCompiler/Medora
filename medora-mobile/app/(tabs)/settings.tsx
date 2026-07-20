import { useEffect, useState } from 'react';
import { View, Text, Switch, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { User, Bell, LogOut, Eye, Users, CalendarClock, Mail, LayoutDashboard, HeartPulse } from 'lucide-react-native';

import { useAuthStore, useUserRole } from '@/lib/stores/auth-store';
import { useAccessibilityStore } from '@/lib/stores/accessibility-store';
import { signOutAndClearSession } from '@/lib/auth/session';
import {
  getUserProfile,
  updateReminderPreferences,
  type ReminderPreferences,
} from '@/lib/firebase/firestore';
import { ROLE_COPY } from '@/lib/types/roles';
import { Card, PageHeading, ListRow, Skeleton } from '@/components/ui';

export default function SettingsScreen() {
  const user = useAuthStore((s) => s.user);
  const role = useUserRole();
  const accessibilityMode = useAccessibilityStore((s) => s.isEnabled);
  const setAccessibilityMode = useAccessibilityStore((s) => s.setEnabled);

  const [preferences, setPreferences] = useState<ReminderPreferences | null>(null);

  useEffect(() => {
    if (!user) return;
    getUserProfile(user.uid).then((profile) => {
      setPreferences(profile?.reminderPreferences ?? { browserEnabled: true, emailEnabled: false });
    });
  }, [user]);

  async function updatePreference(key: keyof ReminderPreferences, value: boolean) {
    if (!user || !preferences) return;
    const next = { ...preferences, [key]: value };
    setPreferences(next);
    await updateReminderPreferences(user.uid, { [key]: value });
  }

  async function handleSignOut() {
    await signOutAndClearSession();
    router.replace('/(auth)/login');
  }

  const isProfessionalCaregiver = role === 'caregiver';
  const showsOwnHealthRows = !isProfessionalCaregiver;

  return (
    <SafeAreaView className="flex-1 bg-canvas" edges={['top', 'left', 'right']}>
      <ScrollView
        className="flex-1 px-5"
        contentContainerClassName="pb-16"
        showsVerticalScrollIndicator={false}
      >
        <View className="mt-3">
          <PageHeading kicker="SETTINGS" title="Settings" />
        </View>

        <View className="mt-2">
          <Text className="text-[13px] font-medium text-neutral-500">{ROLE_COPY[role].subtitle}</Text>
        </View>

        <View className="mt-5 gap-2">
          <ListRow icon={User} label="Profile" onPress={() => router.push('/profile')} />
          {showsOwnHealthRows && (
            <>
              <ListRow icon={Users} label="Family & Caregivers" onPress={() => router.push('/family')} />
              <ListRow icon={CalendarClock} label="Appointments" onPress={() => router.push('/appointments')} />
              <ListRow icon={HeartPulse} label="Emergency Profile" onPress={() => router.push('/emergency-profile')} />
            </>
          )}
          <ListRow icon={Mail} label="My Invitations" onPress={() => router.push('/invitations')} />
          <ListRow
            icon={LayoutDashboard}
            label={isProfessionalCaregiver ? 'My Patients' : 'People I Support'}
            onPress={() => router.push('/caregiver-dashboard')}
          />
          <ListRow icon={Users} label="Connect to a Patient" onPress={() => router.push('/connect-patient')} />
        </View>

        <Card className="mt-4">
          <View className="flex-row items-center justify-between">
            <View className="flex-1 flex-row items-center gap-2">
              <Eye size={18} color="#171717" />
              <View className="flex-1">
                <Text className="text-[15px] font-semibold text-neutral-900">Accessibility Mode</Text>
                <Text className="mt-0.5 text-[13px] text-neutral-500">
                  Larger buttons, cards, and higher contrast throughout the app
                </Text>
              </View>
            </View>
            <Switch
              value={accessibilityMode}
              onValueChange={setAccessibilityMode}
              trackColor={{ false: '#e5e5e5', true: '#171717' }}
            />
          </View>
        </Card>

        <Card className="mt-4">
          <View className="flex-row items-center gap-2">
            <Bell size={18} color="#171717" />
            <Text className="text-[15px] font-semibold text-neutral-900">Reminders</Text>
          </View>

          {!preferences ? (
            <View className="mt-4 gap-3">
              <Skeleton className="h-5 w-full" />
              <Skeleton className="h-5 w-full" />
            </View>
          ) : (
            <>
              <View className="mt-4 flex-row items-center justify-between">
                <Text className="text-[15px] text-neutral-700">Browser notifications</Text>
                <Switch
                  value={preferences.browserEnabled}
                  onValueChange={(v) => updatePreference('browserEnabled', v)}
                  trackColor={{ false: '#e5e5e5', true: '#171717' }}
                />
              </View>
              <View className="mt-3 flex-row items-center justify-between">
                <Text className="text-[15px] text-neutral-700">Email reminders</Text>
                <Switch
                  value={preferences.emailEnabled}
                  onValueChange={(v) => updatePreference('emailEnabled', v)}
                  trackColor={{ false: '#e5e5e5', true: '#171717' }}
                />
              </View>
            </>
          )}
        </Card>

        <View className="mt-4">
          <ListRow
            icon={LogOut}
            iconColor="#dc2626"
            label="Sign out"
            labelColor="text-red-600"
            chevron={false}
            onPress={handleSignOut}
          />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
