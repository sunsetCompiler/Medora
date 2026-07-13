import { View, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { ShieldCheck, ScanLine, CalendarClock, BellRing } from 'lucide-react-native';

import { Button, Card } from '@/components/ui';

const FEATURES = [
  {
    icon: ScanLine,
    title: 'AI Prescription Recognition',
    description: 'Instantly reads printed and supported handwritten prescriptions.',
  },
  {
    icon: CalendarClock,
    title: 'Intelligent Scheduling',
    description: 'Creates clinically-informed medication schedules while considering timing compatibility.',
  },
  {
    icon: BellRing,
    title: 'Daily Medication Reminders',
    description: 'Helps you stay consistent with your medication routine.',
  },
];

/**
 * First screen a brand-new install ever sees. Deliberately spacious and
 * calm (Apple Health / Headspace register) rather than dense — this is
 * a first impression, not a feature list. Three short cards only, no
 * paragraphs.
 */
export default function WelcomeScreen() {
  return (
    <SafeAreaView className="flex-1 bg-canvas">
      <View className="flex-1 justify-between px-7 pb-8 pt-6">
        <View className="items-center">
          <View className="mt-6 h-20 w-20 items-center justify-center rounded-[28px] bg-ink">
            <ShieldCheck size={38} color="#ffffff" />
          </View>
          <Text className="mt-7 text-center text-[36px] font-bold tracking-tight text-neutral-900">
            Medora
          </Text>
          <Text className="mt-3 max-w-[300px] text-center text-[16px] leading-6 text-neutral-500">
            AI-powered prescription understanding and medication management.
          </Text>
        </View>

        <View className="gap-3">
          {FEATURES.map((feature) => (
            <Card key={feature.title} padding="sm" className="flex-row items-center gap-3.5">
              <View className="h-11 w-11 items-center justify-center rounded-full bg-neutral-100">
                <feature.icon size={20} color="#171717" />
              </View>
              <View className="flex-1">
                <Text className="text-[15px] font-semibold text-neutral-900">{feature.title}</Text>
                <Text className="mt-0.5 text-[13px] leading-[18px] text-neutral-500">
                  {feature.description}
                </Text>
              </View>
            </Card>
          ))}
        </View>

        <View className="mt-2">
          <Button label="Continue" onPress={() => router.push('/notification-permission')} />
        </View>
      </View>
    </SafeAreaView>
  );
}
