import { Pressable, Text, View } from 'react-native';

interface TimeStepperProps {
  label: string;
  time: string; // "HH:mm"
  onChange: (time: string) => void;
}

function formatFriendly(time: string): string {
  const [h, m] = time.split(':').map(Number);
  const period = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, '0')} ${period}`;
}

/** A tap-based time picker (step by 15 minutes) — same rationale as DateStepper: avoids a new native dependency for occasional time entry. */
export function TimeStepper({ label, time, onChange }: TimeStepperProps) {
  const [h, m] = time.split(':').map(Number);

  function step(minutes: number) {
    let totalMinutes = h * 60 + m + minutes;
    totalMinutes = ((totalMinutes % 1440) + 1440) % 1440;
    const nextH = Math.floor(totalMinutes / 60);
    const nextM = totalMinutes % 60;
    onChange(`${String(nextH).padStart(2, '0')}:${String(nextM).padStart(2, '0')}`);
  }

  return (
    <View>
      <Text className="mb-1.5 text-[13px] font-medium text-neutral-700">{label}</Text>
      <View className="flex-row items-center justify-between rounded-2xl border border-neutral-200 bg-white px-2 py-2">
        <Pressable onPress={() => step(-15)} hitSlop={10} className="h-9 w-9 items-center justify-center rounded-full active:bg-neutral-100">
          <Text className="text-lg text-neutral-900">−</Text>
        </Pressable>
        <Text className="text-[15px] font-medium text-neutral-900">{formatFriendly(time)}</Text>
        <Pressable onPress={() => step(15)} hitSlop={10} className="h-9 w-9 items-center justify-center rounded-full active:bg-neutral-100">
          <Text className="text-lg text-neutral-900">+</Text>
        </Pressable>
      </View>
    </View>
  );
}
