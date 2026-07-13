import { Text, View } from 'react-native';
import { CircleAlert } from 'lucide-react-native';

/**
 * Consistent inline error surface — replaces bare red <Text> across the app
 * with an icon + message treatment that's easier to notice and read.
 */
export function ErrorBanner({ message }: { message: string }) {
  return (
    <View className="flex-row items-start gap-2 rounded-2xl bg-red-50 px-4 py-3">
      <CircleAlert size={16} color="#dc2626" style={{ marginTop: 1 }} />
      <Text className="flex-1 text-[14px] leading-5 text-red-700">{message}</Text>
    </View>
  );
}
