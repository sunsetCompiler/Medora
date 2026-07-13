import { Pressable, Text } from 'react-native';

interface SuggestionCardProps {
  emoji: string;
  label: string;
  onPress: () => void;
}

/** One tappable suggested-question card on the Ask Medora welcome state. Tapping sends the question immediately. */
export function SuggestionCard({ emoji, label, onPress }: SuggestionCardProps) {
  return (
    <Pressable
      onPress={onPress}
      className="flex-row items-center gap-3 rounded-card bg-white px-4 py-3.5 active:bg-neutral-50"
      style={{
        shadowColor: '#171717',
        shadowOpacity: 0.05,
        shadowRadius: 10,
        shadowOffset: { width: 0, height: 3 },
        elevation: 1,
      }}
    >
      <Text style={{ fontSize: 20 }}>{emoji}</Text>
      <Text className="flex-1 text-[14.5px] leading-5 text-neutral-800">{label}</Text>
    </Pressable>
  );
}
