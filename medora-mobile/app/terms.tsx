import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

const SECTIONS: { title: string; body: string }[] = [
  {
    title: 'AI assistance, not medical advice',
    body:
      'Medora uses artificial intelligence to read prescriptions and suggest medication schedules. ' +
      'This is a convenience tool, not medical advice, and does not replace guidance from your doctor ' +
      'or pharmacist. Always follow your prescribing doctor\'s instructions over anything shown in the app.',
  },
  {
    title: 'OCR and AI limitations',
    body:
      'Text recognition (OCR) and AI extraction can misread handwriting, unusual formatting, or ' +
      'low-quality photos. Medora is designed to avoid inventing medicines it did not actually read, ' +
      'but it cannot guarantee perfect accuracy on every prescription.',
  },
  {
    title: 'Please verify every medicine',
    body:
      'Before taking anything, confirm that the medicine name, dosage, frequency, and duration shown ' +
      'in Medora match what is written on your original prescription and what your pharmacist gave you. ' +
      'If anything looks wrong, trust the physical prescription and your pharmacist, not the app.',
  },
  {
    title: 'Reminder notifications',
    body:
      'Medora sends local reminder notifications to help you stay consistent. Notifications depend on ' +
      'your device\'s settings, battery optimizations, and connectivity, and are not a guaranteed medical ' +
      'safety system. Do not rely on Medora as your only method of remembering critical medication.',
  },
  {
    title: 'Your responsibilities',
    body:
      'You are responsible for reviewing the information Medora extracts, taking your medication as ' +
      'actually prescribed, and seeking professional medical help for any health concerns or emergencies.',
  },
  {
    title: 'Limitation of liability',
    body:
      'Medora and its developers are not liable for any harm resulting from missed doses, incorrect ' +
      'information, notification delivery failures, or reliance on AI-generated content. The app is ' +
      'provided "as is," without warranties of any kind, to the fullest extent permitted by law.',
  },
];

export default function TermsScreen() {
  return (
    <SafeAreaView className="flex-1 bg-canvas" edges={['left', 'right', 'bottom']}>
      <ScrollView className="flex-1 px-5 pt-4" contentContainerClassName="pb-10">
        <Text className="text-[26px] font-bold tracking-tight text-neutral-900">
          Terms & Conditions
        </Text>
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
