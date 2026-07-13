import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

const SECTIONS: { title: string; body: string }[] = [
  {
    title: 'What we store',
    body:
      'Medora stores your account details (email, display name), scanned prescription images and the ' +
      'text read from them, the medicines and schedules generated from your prescriptions, and your ' +
      'notification preferences. This data is used only to provide Medora\'s features to you.',
  },
  {
    title: 'Firebase usage',
    body:
      'Medora uses Google Firebase for authentication, data storage (Firestore), and prescription image ' +
      'storage. Your data is stored under your own account and is not shared with other Medora users. ' +
      'Firebase\'s own privacy and security practices apply to how this data is hosted.',
  },
  {
    title: 'AI processing',
    body:
      'Prescription text is sent to an AI service to help identify medicines, dosages, and schedules. ' +
      'Only the text needed for this processing is sent — never your account credentials.',
  },
  {
    title: 'Reminder notifications',
    body:
      'Medication reminders are scheduled locally on your device using the information in your active ' +
      'medicine list. Reminder scheduling data does not leave your device beyond what is needed to keep ' +
      'your medicine list in sync with your account.',
  },
  {
    title: 'Your control over your data',
    body:
      'You can delete a scanned prescription or an individual medicine at any time from within the app; ' +
      'doing so removes the associated data, schedule entries, and reminders. You can also edit your ' +
      'display name from your Profile at any time.',
  },
  {
    title: 'Data retention',
    body:
      'Your data is retained for as long as your account exists, so your prescription history remains ' +
      'available to you. Deleting your account removes your stored data.',
  },
];

export default function PrivacyScreen() {
  return (
    <SafeAreaView className="flex-1 bg-canvas" edges={['left', 'right', 'bottom']}>
      <ScrollView className="flex-1 px-5 pt-4" contentContainerClassName="pb-10">
        <Text className="text-[26px] font-bold tracking-tight text-neutral-900">Privacy Policy</Text>
        <Text className="mt-2 text-[14px] text-neutral-500">Last updated: 2026</Text>

        <View className="mt-6 gap-6">
          {SECTIONS.map((section) => (
            <View key={section.title}>
              <Text className="text-[16px] font-semibold text-neutral-900">{section.title}</Text>
              <Text className="mt-2 text-[15px] leading-6 text-neutral-600">{section.body}</Text>
            </View>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
