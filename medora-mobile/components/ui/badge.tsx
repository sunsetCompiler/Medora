import { Text, View } from 'react-native';

type Tone = 'success' | 'warning' | 'danger' | 'neutral';

const TONE_STYLES: Record<Tone, { bg: string; text: string }> = {
  success: { bg: 'bg-green-100', text: 'text-green-700' },
  warning: { bg: 'bg-amber-100', text: 'text-amber-700' },
  danger: { bg: 'bg-red-100', text: 'text-red-700' },
  neutral: { bg: 'bg-neutral-100', text: 'text-neutral-700' },
};

/** Small rounded pill used for confidence scores, status words, and tags. */
export function Badge({ label, tone = 'neutral' }: { label: string; tone?: Tone }) {
  const t = TONE_STYLES[tone];
  return (
    <View className={`rounded-full px-3 py-1 ${t.bg}`}>
      <Text className={`text-xs font-semibold ${t.text}`}>{label}</Text>
    </View>
  );
}

/** Maps a 0-100 confidence score to the right tone, matching prior thresholds. */
export function confidenceTone(confidence: number): Tone {
  if (confidence >= 80) return 'success';
  if (confidence >= 50) return 'warning';
  return 'danger';
}
