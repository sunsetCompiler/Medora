import { useCallback, useEffect, useState } from 'react';
import { View, Text, ScrollView, Linking, Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Bell, BellOff, Settings as SettingsIcon } from 'lucide-react-native';

import { useAuthStore } from '@/lib/stores/auth-store';
import { useMedicationStore } from '@/lib/stores/medication-store';
import {
  requestNotificationPermission,
  scheduleReminders,
  cancelAllReminders,
  getScheduledReminders,
} from '@/lib/notifications/schedule-reminders';
import { Card, Button, ReadingText, ErrorBanner } from '@/components/ui';

export default function NotificationsScreen() {
  const user = useAuthStore((s) => s.user);
  const { medicines, loadMedicines } = useMedicationStore();
  const [enabled, setEnabled] = useState(false);
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [permissionDenied, setPermissionDenied] = useState(false);

  const refresh = useCallback(async () => {
    const scheduled = await getScheduledReminders();
    setCount(scheduled.length);
    setEnabled(scheduled.length > 0);
  }, []);

  useEffect(() => {
    refresh().catch(() => {});
    // This screen can be reached directly (deep link, notification
    // tap) before the Home tab ever mounts, in which case the
    // medication store is still empty and "Enable reminders" would
    // schedule nothing — pull the user's real medicines so enabling
    // has something to schedule.
    if (user && medicines.length === 0) {
      loadMedicines(user.uid).catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  async function handleEnable() {
    setError('');
    setPermissionDenied(false);
    setLoading(true);
    try {
      // Ensure the store holds this person's actual medicines before
      // scheduling (see the mount effect above).
      if (user && useMedicationStore.getState().medicines.length === 0) {
        await loadMedicines(user.uid);
      }

      const granted = await requestNotificationPermission();
      if (!granted) {
        // Once the OS permission is permanently denied, requesting
        // again returns "denied" without showing a dialog — the button
        // used to silently do nothing. Explain why and offer the
        // device-settings door instead.
        setPermissionDenied(true);
        setError(
          'Notifications are turned off for Medora. Enable them in your device settings to receive reminders.'
        );
        return;
      }

      const state = useMedicationStore.getState();
      await scheduleReminders(state.medicines, state.schedule);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not enable reminders. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  async function handleDisable() {
    setError('');
    setPermissionDenied(false);
    setLoading(true);
    try {
      await cancelAllReminders();
      await refresh();
    } catch {
      setError('Could not turn off reminders. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <SafeAreaView className="flex-1 bg-canvas" edges={['left', 'right', 'bottom']}>
      <ScrollView className="flex-1 px-5 pt-4" contentContainerClassName="pb-10">
        <Text className="text-[26px] font-bold tracking-tight text-neutral-900">Reminders</Text>
        <Text className="mt-2 text-[15px] leading-5 text-neutral-600">
          Get notified 5 minutes before each dose, at the scheduled time, and with follow-up
          reminders if it isn&apos;t marked taken.
        </Text>

        <Card padding="lg" radius="panel" className="mt-8 items-center">
          <View className={`h-16 w-16 items-center justify-center rounded-full ${enabled ? 'bg-green-50' : 'bg-neutral-100'}`}>
            {enabled ? <Bell size={30} color="#16a34a" /> : <BellOff size={30} color="#a3a3a3" />}
          </View>
          <ReadingText baseSize={18} className="mt-4 font-semibold text-neutral-900">
            {enabled ? `${count} reminders scheduled` : 'Reminders are off'}
          </ReadingText>
          <ReadingText baseSize={14} className="mt-1 text-center text-neutral-500">
            {enabled
              ? "We'll notify you for every upcoming dose."
              : 'Turn these on to get notified for each dose.'}
          </ReadingText>

          <View className="mt-6 w-full">
            <Button
              label={enabled ? 'Turn off reminders' : 'Enable reminders'}
              variant={enabled ? 'destructive' : 'primary'}
              loading={loading}
              onPress={enabled ? handleDisable : handleEnable}
            />
          </View>

          {error ? (
            <View className="mt-4 w-full gap-3">
              <ErrorBanner message={error} />
              {permissionDenied && (
                <Pressable
                  onPress={() => Linking.openSettings().catch(() => {})}
                  className="flex-row items-center justify-center gap-2 rounded-full border border-neutral-300 bg-white px-5 py-3 active:bg-neutral-50"
                  accessibilityRole="button"
                >
                  <SettingsIcon size={16} color="#171717" />
                  <Text className="text-[15px] font-semibold text-neutral-900">Open device settings</Text>
                </Pressable>
              )}
            </View>
          ) : null}
        </Card>

      </ScrollView>
    </SafeAreaView>
  );
}
