import { View, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { BellRing } from 'lucide-react-native';

import { registerForNotifications } from '@/lib/notifications/schedule-reminders';
import { Button } from '@/components/ui';

/**
 * Explains WHY notifications matter before ever showing the system
 * permission dialog — the dialog itself is only triggered from
 * "Enable Notifications" below, never automatically, so a person who
 * hasn't yet understood why we're asking never sees an unexplained OS
 * prompt.
 */
export default function NotificationPermissionScreen() {
  async function handleEnable() {
    await registerForNotifications().catch(() => {});
    router.push('/role-selection');
  }

  function handleSkip() {
    router.push('/role-selection');
  }

  return (
    <SafeAreaView className="flex-1 bg-canvas">
      <View className="flex-1 justify-between px-7 pb-8 pt-10">
        <View className="items-center pt-10">
          <View className="h-20 w-20 items-center justify-center rounded-full bg-neutral-900/5">
            <BellRing size={36} color="#171717" />
          </View>
          <Text className="mt-8 text-center text-[28px] font-bold tracking-tight text-neutral-900">
            Stay on track
          </Text>
          <Text className="mt-4 max-w-[300px] text-center text-[16px] leading-6 text-neutral-600">
            Medication reminders are the core feature of Medora. Allowing notifications helps
            ensure you never miss an important dose.
          </Text>
        </View>

        <View className="gap-3">
          <Button label="Enable Notifications" onPress={handleEnable} />
          <Button label="Maybe Later" variant="ghost" onPress={handleSkip} />
        </View>
      </View>
    </SafeAreaView>
  );
}
