import { useEffect, useState } from 'react';
import { View, Text, Pressable, ScrollView, ActivityIndicator, KeyboardAvoidingView, Platform, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import * as Crypto from 'expo-crypto';
import { Search, Check, CalendarDays } from 'lucide-react-native';

import { useAuthStore } from '@/lib/stores/auth-store';
import { useMedicationStore } from '@/lib/stores/medication-store';
import { searchMedicines } from '@/lib/api/medicines';
import { isValidDosage } from '@/lib/validation';
import type { MedicineRecord, Medicine, RecurrencePattern } from '@/lib/api/types';
import { Card, TextField, Button, ErrorBanner, CalendarPicker, SuccessOverlay } from '@/components/ui';

function toIsoDate(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate()
  ).padStart(2, '0')}`;
}

function formatFriendlyDate(iso: string): string {
  const [yy, mm, dd] = iso.split('-').map(Number);
  return new Date(yy, mm - 1, dd).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

type RecurrenceOption =
  | 'daily'
  | 'weekdays'
  | 'interval'
  | 'alternateDays'
  | 'alternateWeeks'
  | 'weekly'
  | 'monthly'
  | 'yearly'
  | 'asNeeded';

const RECURRENCE_OPTIONS: { value: RecurrenceOption; label: string }[] = [
  { value: 'daily', label: 'Daily' },
  { value: 'weekdays', label: 'Specific days' },
  { value: 'alternateDays', label: 'Alternate days' },
  { value: 'alternateWeeks', label: 'Alternate weeks' },
  { value: 'interval', label: 'Every X days' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'yearly', label: 'Yearly' },
  { value: 'asNeeded', label: 'As needed' },
];

const WEEKDAYS = [
  { value: 0, label: 'Sun' },
  { value: 1, label: 'Mon' },
  { value: 2, label: 'Tue' },
  { value: 3, label: 'Wed' },
  { value: 4, label: 'Thu' },
  { value: 5, label: 'Fri' },
  { value: 6, label: 'Sat' },
];

const TIME_PRESETS = [
  { label: 'Morning', time: '08:00' },
  { label: 'Afternoon', time: '13:00' },
  { label: 'Evening', time: '18:00' },
  { label: 'Night', time: '21:00' },
];

/**
 * Adds a medicine directly, without scanning a prescription. Once
 * saved, it's added to the same active-medicines list prescription-
 * derived medicines live in (useMedicationStore.addMedicine), so it
 * automatically appears in the dashboard, gets a real schedule and
 * reminders, and is included in interaction/safety analysis and Ask
 * Medora's context — no separate code path for any of that.
 */
export default function AddMedicineScreen() {
  const user = useAuthStore((s) => s.user);
  const addMedicine = useMedicationStore((s) => s.addMedicine);

  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<MedicineRecord[]>([]);
  const [searching, setSearching] = useState(false);
  const [selected, setSelected] = useState<MedicineRecord | null>(null);

  const [dosage, setDosage] = useState('');
  const [notes, setNotes] = useState('');
  const [isLifetime, setIsLifetime] = useState(true);
  const [startDate, setStartDate] = useState(toIsoDate(new Date()));
  const [endDate, setEndDate] = useState(toIsoDate(new Date()));

  const [recurrenceOption, setRecurrenceOption] = useState<RecurrenceOption>('daily');
  const [selectedWeekdays, setSelectedWeekdays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [intervalDays, setIntervalDays] = useState(2);
  const [selectedTimes, setSelectedTimes] = useState<string[]>(['08:00']);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [showSuccess, setShowSuccess] = useState(false);
  const [calendarFor, setCalendarFor] = useState<'start' | 'end' | null>(null);

  useEffect(() => {
    if (selected || query.trim().length < 2) {
      setSuggestions([]);
      return;
    }
    setSearching(true);
    const timeout = setTimeout(async () => {
      try {
        setSuggestions(await searchMedicines(query));
      } finally {
        setSearching(false);
      }
    }, 300);
    return () => clearTimeout(timeout);
  }, [query, selected]);

  function toggleWeekday(day: number) {
    setSelectedWeekdays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort()
    );
  }

  function toggleTime(time: string) {
    setSelectedTimes((prev) =>
      prev.includes(time) ? prev.filter((t) => t !== time) : [...prev, time].sort()
    );
  }

  function buildRecurrence(): RecurrencePattern {
    switch (recurrenceOption) {
      case 'daily':
        return { type: 'daily' };
      case 'weekdays':
        return { type: 'weekdays', days: selectedWeekdays.length ? selectedWeekdays : [1, 2, 3, 4, 5] };
      case 'interval':
        return { type: 'interval', everyNDays: Math.max(2, intervalDays) };
      case 'alternateDays':
        return { type: 'interval', everyNDays: 2 };
      case 'alternateWeeks':
        return { type: 'interval', everyNDays: 14 };
      case 'weekly':
        return { type: 'interval', everyNDays: 7 };
      case 'monthly': {
        const [, , d] = startDate.split('-').map(Number);
        return { type: 'monthly', dayOfMonth: d };
      }
      case 'yearly': {
        const [, m, d] = startDate.split('-').map(Number);
        return { type: 'yearly', month: m, day: d };
      }
      case 'asNeeded':
        return { type: 'asNeeded' };
    }
  }

  async function saveMedicine() {
    if (!user || !selected) return;
    setError('');
    setSaving(true);
    try {
      const medicine: Medicine = {
        id: Crypto.randomUUID(),
        name: selected.name,
        manufacturer: selected.manufacturer,
        generic: selected.generic,
        dosage: dosage.trim(),
        frequency:
          RECURRENCE_OPTIONS.find((o) => o.value === recurrenceOption)?.label ?? 'Daily',
        instructions: notes.trim(),
        confidence: 1,
        reason: 'Added manually',
        completed: false,
        manualSchedule: {
          recurrence: buildRecurrence(),
          times: recurrenceOption === 'asNeeded' ? [] : selectedTimes,
          startDate,
          endDate: isLifetime ? undefined : endDate,
          notes: notes.trim() || undefined,
        },
      };

      await addMedicine(user.uid, medicine);
      setShowSuccess(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save this medicine. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  function handleSave() {
    if (!user || !selected) return;
    if (!isValidDosage(dosage)) {
      setError('Please enter a valid dosage greater than zero (e.g. "1 tablet" or "500mg").');
      return;
    }
    if (recurrenceOption !== 'asNeeded' && selectedTimes.length === 0) {
      setError('Please choose at least one time.');
      return;
    }

    // The exact same medicine is already on the list — warn before
    // adding a duplicate, but still allow an intentional re-add (e.g.
    // a refill with a different duration) rather than blocking it.
    const existing = useMedicationStore
      .getState()
      .medicines.find((m) => m.name.trim().toLowerCase() === selected.name.trim().toLowerCase());
    if (existing) {
      Alert.alert(
        'Already in your medicines',
        `${selected.name} is already on your list. Add it again?`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Add anyway', onPress: () => void saveMedicine() },
        ]
      );
      return;
    }

    void saveMedicine();
  }

  return (
    <SafeAreaView className="flex-1 bg-canvas" edges={['left', 'right', 'bottom']}>
      <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView className="flex-1 px-5 pt-4" contentContainerClassName="pb-10" keyboardShouldPersistTaps="handled">
        {!selected ? (
          <View>
            <Text className="text-[26px] font-bold tracking-tight text-neutral-900">Add Medicine</Text>
            <Text className="mt-2 text-[15px] leading-6 text-neutral-500">
              Search for a medicine to add it directly, without scanning a prescription.
            </Text>

            <View className="mt-6">
              <TextField
                value={query}
                onChangeText={setQuery}
                placeholder="Start typing a medicine name..."
                autoFocus
                returnKeyType="search"
              />
              {searching && <ActivityIndicator className="mt-3" color="#171717" />}
            </View>

            <View className="mt-3 gap-2">
              {suggestions.map((s) => (
                <Pressable
                  key={s.id}
                  onPress={() => {
                    setSelected(s);
                    setQuery(s.name);
                  }}
                >
                  <Card padding="sm" className="flex-row items-center gap-3">
                    <View className="h-9 w-9 items-center justify-center rounded-full bg-neutral-100">
                      <Search size={16} color="#737373" />
                    </View>
                    <View className="flex-1">
                      <Text className="text-[15px] font-medium text-neutral-900">{s.name}</Text>
                      <Text className="text-sm text-neutral-500">
                        {[s.manufacturer, s.generic.join(', ')].filter(Boolean).join(' • ')}
                      </Text>
                    </View>
                  </Card>
                </Pressable>
              ))}
            </View>
          </View>
        ) : (
          <View>
            <Pressable onPress={() => setSelected(null)} hitSlop={8} className="mb-2">
              <Text className="text-[13px] font-medium text-neutral-500">‹ Change medicine</Text>
            </Pressable>
            <Text className="text-[24px] font-bold tracking-tight text-neutral-900">{selected.name}</Text>
            <Text className="mt-1 text-[14px] text-neutral-500">
              {[selected.manufacturer, selected.generic.join(', ')].filter(Boolean).join(' • ')}
            </Text>

            <View className="mt-6 gap-4">
              <TextField label="Dosage" value={dosage} onChangeText={setDosage} placeholder="e.g. 1 tablet" returnKeyType="next" />
              <TextField
                label="Notes (optional)"
                value={notes}
                onChangeText={setNotes}
                placeholder="e.g. Take with water"
                returnKeyType="done"
              />

              <View>
                <Text className="mb-1.5 text-[13px] font-medium text-neutral-700">Duration</Text>
                <View className="flex-row items-center gap-2">
                  <Pressable
                    onPress={() => setIsLifetime(true)}
                    className={`flex-1 items-center rounded-full py-2.5 ${
                      isLifetime ? 'bg-ink' : 'border border-neutral-300 bg-white'
                    }`}
                  >
                    <Text className={isLifetime ? 'text-white' : 'text-neutral-900'}>Lifetime</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => setIsLifetime(false)}
                    className={`flex-1 items-center rounded-full py-2.5 ${
                      !isLifetime ? 'bg-ink' : 'border border-neutral-300 bg-white'
                    }`}
                  >
                    <Text className={!isLifetime ? 'text-white' : 'text-neutral-900'}>Set end date</Text>
                  </Pressable>
                </View>
              </View>

              <View>
                <Text className="mb-1.5 text-[13px] font-medium text-neutral-700">Start date</Text>
                <Pressable
                  onPress={() => setCalendarFor('start')}
                  accessibilityRole="button"
                  accessibilityLabel="Choose start date"
                  className="flex-row items-center justify-between rounded-2xl border border-neutral-200 bg-white px-4 py-3.5"
                >
                  <Text className="text-[15px] text-neutral-900">{formatFriendlyDate(startDate)}</Text>
                  <CalendarDays size={17} color="#737373" />
                </Pressable>
              </View>
              {!isLifetime && (
                <View>
                  <Text className="mb-1.5 text-[13px] font-medium text-neutral-700">End date</Text>
                  <Pressable
                    onPress={() => setCalendarFor('end')}
                    accessibilityRole="button"
                    accessibilityLabel="Choose end date"
                    className="flex-row items-center justify-between rounded-2xl border border-neutral-200 bg-white px-4 py-3.5"
                  >
                    <Text className="text-[15px] text-neutral-900">{formatFriendlyDate(endDate)}</Text>
                    <CalendarDays size={17} color="#737373" />
                  </Pressable>
                </View>
              )}

              {calendarFor && (
                <CalendarPicker
                  visible
                  isoDate={calendarFor === 'start' ? startDate : endDate}
                  minIsoDate={calendarFor === 'end' ? startDate : undefined}
                  onSelect={(iso) => {
                    if (calendarFor === 'start') setStartDate(iso);
                    else setEndDate(iso);
                    setCalendarFor(null);
                  }}
                  onClose={() => setCalendarFor(null)}
                />
              )}

              <View>
                <Text className="mb-1.5 text-[13px] font-medium text-neutral-700">Repeats</Text>
                <View className="flex-row flex-wrap items-center gap-2">
                  {RECURRENCE_OPTIONS.map((option) => {
                    const active = recurrenceOption === option.value;
                    return (
                      <Pressable
                        key={option.value}
                        onPress={() => setRecurrenceOption(option.value)}
                        className={`rounded-full border px-4 py-2 ${
                          active ? 'border-ink bg-ink' : 'border-neutral-200 bg-white'
                        }`}
                      >
                        <Text className={active ? 'text-white' : 'text-neutral-900'}>{option.label}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              {recurrenceOption === 'weekdays' && (
                <View className="flex-row flex-wrap items-center gap-2">
                  {WEEKDAYS.map((day) => {
                    const active = selectedWeekdays.includes(day.value);
                    return (
                      <Pressable
                        key={day.value}
                        onPress={() => toggleWeekday(day.value)}
                        className={`h-11 w-11 items-center justify-center rounded-full ${
                          active ? 'bg-ink' : 'border border-neutral-300 bg-white'
                        }`}
                      >
                        <Text className={active ? 'text-white' : 'text-neutral-900'}>{day.label[0]}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              )}

              {recurrenceOption === 'interval' && (
                <View className="flex-row items-center gap-3">
                  <Text className="text-[15px] text-neutral-700">Every</Text>
                  <Pressable
                    onPress={() => setIntervalDays((n) => Math.max(2, n - 1))}
                    className="h-10 w-10 items-center justify-center rounded-full border border-neutral-300"
                  >
                    <Text className="text-lg text-neutral-900">−</Text>
                  </Pressable>
                  <Text className="w-10 text-center text-[15px] font-semibold text-neutral-900">
                    {intervalDays}
                  </Text>
                  <Pressable
                    onPress={() => setIntervalDays((n) => n + 1)}
                    className="h-10 w-10 items-center justify-center rounded-full border border-neutral-300"
                  >
                    <Text className="text-lg text-neutral-900">+</Text>
                  </Pressable>
                  <Text className="text-[15px] text-neutral-700">days</Text>
                </View>
              )}

              {recurrenceOption !== 'asNeeded' && (
                <View>
                  <Text className="mb-1.5 text-[13px] font-medium text-neutral-700">
                    Reminder times (select one or more)
                  </Text>
                  <View className="flex-row flex-wrap items-center gap-2">
                    {TIME_PRESETS.map((preset) => {
                      const active = selectedTimes.includes(preset.time);
                      return (
                        <Pressable
                          key={preset.time}
                          onPress={() => toggleTime(preset.time)}
                          className={`flex-row items-center gap-1.5 rounded-full border px-3.5 py-2 ${
                            active ? 'border-ink bg-ink' : 'border-neutral-200 bg-white'
                          }`}
                        >
                          {active && <Check size={13} color="white" />}
                          <Text className={active ? 'text-white' : 'text-neutral-900'}>
                            {preset.label} · {preset.time}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              )}
            </View>

            {error ? (
              <View className="mt-4">
                <ErrorBanner message={error} />
              </View>
            ) : null}

            <View className="mt-7">
              <Button label={saving ? 'Saving...' : 'Add Medicine'} loading={saving} onPress={handleSave} />
            </View>
          </View>
        )}
      </ScrollView>
      </KeyboardAvoidingView>

      {showSuccess ? (
        <SuccessOverlay
          title="Medicine added"
          message="Your schedule and reminders are ready."
          onDone={() => router.replace('/(tabs)')}
        />
      ) : null}
    </SafeAreaView>
  );
}
