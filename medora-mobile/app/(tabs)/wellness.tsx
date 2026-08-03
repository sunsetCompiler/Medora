import { useEffect } from 'react';
import { View, Text, ScrollView, Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Dumbbell, Brain, Flame, Check } from 'lucide-react-native';

import { useAuthStore } from '@/lib/stores/auth-store';
import { useWellnessStore, getCurrentStreak, getWeeklyCompletionRatio, isTodayPhysicalDone, isTodayBrainDone, type Mood } from '@/lib/stores/wellness-store';
import {
  MOBILITY_LEVELS,
  getTodaysPhysicalExercise,
  getTodaysBrainActivity,
  resolveExerciseInstructions,
} from '@/lib/wellness/content';
import { Card, Button, ReadingText, FadeIn } from '@/components/ui';

const MOODS: { value: Mood; emoji: string; label: string }[] = [
  { value: 'great', emoji: '😊', label: 'Great' },
  { value: 'good', emoji: '🙂', label: 'Good' },
  { value: 'okay', emoji: '😐', label: 'Okay' },
  { value: 'not-good', emoji: '😞', label: 'Not so good' },
];

function todayKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export default function WellnessScreen() {
  const user = useAuthStore((s) => s.user);
  const {
    isHydrated,
    mobility,
    completions,
    moods,
    hydrate,
    setMobility,
    completePhysical,
    completeBrain,
    setTodayMood,
  } = useWellnessStore();

  useEffect(() => {
    if (user) hydrate(user.uid);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  if (!isHydrated) return <SafeAreaView className="flex-1 bg-canvas" edges={['top', 'left', 'right']} />;

  const todayMood = moods[todayKey()] ?? null;
  const physicalExercise = getTodaysPhysicalExercise();
  const brainActivity = getTodaysBrainActivity();
  const physicalDone = isTodayPhysicalDone(completions);
  const brainDone = isTodayBrainDone(completions);
  const streak = getCurrentStreak(completions);
  const weeklyRatio = getWeeklyCompletionRatio(completions);

  return (
    <SafeAreaView className="flex-1 bg-canvas" edges={['top', 'left', 'right']}>
      <ScrollView className="flex-1 px-5" contentContainerClassName="pb-10" showsVerticalScrollIndicator={false}>
        <View className="mt-3">
          <Text className="text-[11px] font-semibold uppercase tracking-[2.5px] text-neutral-500">
            DAILY COMPANION
          </Text>
          <Text className="mt-2 text-[32px] font-bold tracking-tight text-neutral-900">Wellness</Text>
        </View>

        {/* Daily check-in */}
        <Card className="mt-6">
          <ReadingText baseSize={16} className="font-semibold text-neutral-900">
            How are you feeling today?
          </ReadingText>
          <View className="mt-3 flex-row items-center justify-between">
            {MOODS.map((m) => {
              const active = todayMood === m.value;
              return (
                <Pressable
                  key={m.value}
                  onPress={() => user && setTodayMood(user.uid, m.value)}
                  className={`items-center gap-1 rounded-2xl px-3 py-2.5 ${active ? 'bg-neutral-100' : ''}`}
                >
                  <Text style={{ fontSize: 26 }}>{m.emoji}</Text>
                  <Text className={`text-[11px] ${active ? 'font-semibold text-neutral-900' : 'text-neutral-500'}`}>
                    {m.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {todayMood === 'not-good' && (
            <View className="mt-4 rounded-2xl bg-amber-50 p-3.5">
              <Text className="text-[14px] leading-5 text-amber-900">
                I&apos;m sorry you&apos;re not feeling your best today. Please remember to take your
                medicines as prescribed, and consider reaching out to a family member or your
                doctor if you need support. You don&apos;t have to manage this alone.
              </Text>
            </View>
          )}
        </Card>

        {/* Mobility level */}
        {!mobility ? (
          <Card className="mt-4">
            <ReadingText baseSize={16} className="font-semibold text-neutral-900">
              What&apos;s your mobility level?
            </ReadingText>
            <Text className="mt-1 text-[13px] text-neutral-500">
              This helps Medora suggest safe daily exercises for you.
            </Text>
            <View className="mt-3 gap-2">
              {MOBILITY_LEVELS.map((level) => (
                <Pressable
                  key={level.value}
                  onPress={() => user && setMobility(user.uid, level.value)}
                  className="rounded-2xl border border-neutral-200 bg-white px-4 py-3 active:bg-neutral-50"
                >
                  <Text className="text-[15px] text-neutral-900">{level.label}</Text>
                </Pressable>
              ))}
            </View>
          </Card>
        ) : (
          <>
            <FadeIn index={0}>
              <Card className="mt-4">
                <View className="flex-row items-center gap-3">
                  <View className="h-10 w-10 items-center justify-center rounded-full bg-neutral-100">
                    <Dumbbell size={18} color="#171717" />
                  </View>
                  <View className="flex-1">
                    <Text className="text-[11px] font-semibold uppercase tracking-[1.5px] text-neutral-500">
                      TODAY&apos;S PHYSICAL EXERCISE
                    </Text>
                    <ReadingText baseSize={18} className="font-semibold text-neutral-900">
                      {physicalExercise.name}
                    </ReadingText>
                  </View>
                </View>
                <ReadingText baseSize={14} className="mt-3 text-neutral-600">
                  {resolveExerciseInstructions(physicalExercise, mobility)}
                </ReadingText>
                <ReadingText baseSize={12} className="mt-2 text-neutral-400">{physicalExercise.minutes}</ReadingText>
                <View className="mt-4">
                  {physicalDone ? (
                    <View className="flex-row items-center justify-center gap-2 rounded-full bg-green-50 py-3">
                      <Check size={16} color="#16a34a" />
                      <Text className="font-semibold text-green-700">Completed today</Text>
                    </View>
                  ) : (
                    <Button label="Mark as Done" onPress={() => user && completePhysical(user.uid)} />
                  )}
                </View>
              </Card>
            </FadeIn>

            <FadeIn index={1}>
              <Card className="mt-4">
                <View className="flex-row items-center gap-3">
                  <View className="h-10 w-10 items-center justify-center rounded-full bg-neutral-100">
                    <Brain size={18} color="#171717" />
                  </View>
                  <View className="flex-1">
                    <Text className="text-[11px] font-semibold uppercase tracking-[1.5px] text-neutral-500">
                      TODAY&apos;S BRAIN EXERCISE
                    </Text>
                    <ReadingText baseSize={18} className="font-semibold text-neutral-900">
                      {brainActivity.name}
                    </ReadingText>
                  </View>
                </View>
                <ReadingText baseSize={14} className="mt-3 text-neutral-600">
                  {brainActivity.instructions}
                </ReadingText>
                <ReadingText baseSize={12} className="mt-2 text-neutral-400">{brainActivity.minutes}</ReadingText>
                <View className="mt-4">
                  {brainDone ? (
                    <View className="flex-row items-center justify-center gap-2 rounded-full bg-green-50 py-3">
                      <Check size={16} color="#16a34a" />
                      <Text className="font-semibold text-green-700">Completed today</Text>
                    </View>
                  ) : (
                    <Button label="Mark as Done" onPress={() => user && completeBrain(user.uid)} />
                  )}
                </View>
              </Card>
            </FadeIn>

            <Card className="mt-4">
              <View className="flex-row items-center gap-3">
                <View className="h-10 w-10 items-center justify-center rounded-full bg-orange-50">
                  <Flame size={18} color="#ea580c" />
                </View>
                <View className="flex-1">
                  <Text className="text-[11px] font-semibold uppercase tracking-[1.5px] text-neutral-500">
                    CURRENT STREAK
                  </Text>
                  <Text className="text-[22px] font-bold text-neutral-900">
                    {streak} {streak === 1 ? 'day' : 'days'}
                  </Text>
                </View>
              </View>

              <View className="mt-4">
                <Text className="text-[13px] font-medium text-neutral-600">This week</Text>
                <View className="mt-2 h-2.5 overflow-hidden rounded-full bg-neutral-100">
                  <View
                    className="h-full rounded-full bg-ink"
                    style={{ width: `${Math.round(weeklyRatio * 100)}%` }}
                  />
                </View>
              </View>

              <Pressable onPress={() => user && setMobility(user.uid, null)} className="mt-4">
                <Text className="text-[12px] text-neutral-400 underline">
                  Mobility: {MOBILITY_LEVELS.find((l) => l.value === mobility)?.label} · Change
                </Text>
              </Pressable>
            </Card>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
