import { useEffect, useState } from 'react';
import { View, Text, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Bell, BellOff } from 'lucide-react-native';

import { useMedicationStore } from '@/lib/stores/medication-store';
import {
  requestNotificationPermission,
  scheduleReminders,
  cancelAllReminders,
  getScheduledReminders,
} from '@/lib/notifications/schedule-reminders';
import { Card, Button, ReadingText } from '@/components/ui';

export default function NotificationsScreen() {
  const { medicines, schedule } = useMedicationStore();
  const [enabled, setEnabled] = useState(false);
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(false);

  async function refresh() {
    const scheduled = await getScheduledReminders();
    setCount(scheduled.length);
    setEnabled(scheduled.length > 0);
  }

  useEffect(() => {
    refresh();
  }, []);

  async function handleEnable() {
    setLoading(true);
    try {
      const granted = await requestNotificationPermission();
      if (!granted) return;
      await scheduleReminders(medicines, schedule);
      await refresh();
    } finally {
      setLoading(false);
    }
  }

  async function handleDisable() {
    setLoading(true);
    try {
      await cancelAllReminders();
      await refresh();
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
        </Card>

        <Text className="mt-6 text-[13px] leading-5 text-neutral-500">
          Email reminders can be toggled in Settings — the backend sends those independently
          of what&apos;s configured here.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}
