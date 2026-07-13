import { Pressable, Text, View } from 'react-native';
import { ChevronLeft, ChevronRight } from 'lucide-react-native';

function toIsoDate(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate()
  ).padStart(2, '0')}`;
}

function formatFriendly(date: Date): string {
  return date.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}

interface DateStepperProps {
  label: string;
  isoDate: string;
  onChange: (isoDate: string) => void;
  minIsoDate?: string;
}

/**
 * A tap-based date picker (step by day, or jump to Today) rather than
 * a native calendar widget — this avoids adding a new native
 * dependency (and the config-plugin/rebuild that comes with one) just
 * for occasional start/end date entry, while staying easy for anyone
 * to use without typing a date by hand.
 */
export function DateStepper({ label, isoDate, onChange, minIsoDate }: DateStepperProps) {
  const [y, m, d] = isoDate.split('-').map(Number);
  const date = new Date(y, m - 1, d);

  function step(days: number) {
    const next = new Date(date);
    next.setDate(next.getDate() + days);
    if (minIsoDate && toIsoDate(next) < minIsoDate) return;
    onChange(toIsoDate(next));
  }

  return (
    <View>
      <Text className="mb-1.5 text-[13px] font-medium text-neutral-700">{label}</Text>
      <View className="flex-row items-center justify-between rounded-2xl border border-neutral-200 bg-white px-2 py-2">
        <Pressable onPress={() => step(-1)} hitSlop={10} className="h-9 w-9 items-center justify-center rounded-full active:bg-neutral-100">
          <ChevronLeft size={18} color="#171717" />
        </Pressable>
        <Pressable onPress={() => onChange(toIsoDate(new Date()))} hitSlop={4}>
          <Text className="text-[15px] font-medium text-neutral-900">{formatFriendly(date)}</Text>
        </Pressable>
        <Pressable onPress={() => step(1)} hitSlop={10} className="h-9 w-9 items-center justify-center rounded-full active:bg-neutral-100">
          <ChevronRight size={18} color="#171717" />
        </Pressable>
      </View>
    </View>
  );
}

export { toIsoDate };
