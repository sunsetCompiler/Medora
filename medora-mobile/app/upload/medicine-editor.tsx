import { useEffect, useState } from 'react';
import { View, Text, Pressable, ScrollView, ActivityIndicator, KeyboardAvoidingView, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams, Stack } from 'expo-router';

import { useUploadDraftStore } from '@/lib/stores/upload-draft-store';
import { searchMedicines } from '@/lib/api/medicines';
import type { MedicineRecord } from '@/lib/api/types';
import { TextField, Card } from '@/components/ui';

const FREQUENCY_OPTIONS = ['Once daily', 'Twice daily', 'Three times daily', 'Every other day', 'As needed'];

export default function MedicineEditorScreen() {
  const params = useLocalSearchParams<{ id?: string }>();
  const { items, updateItem, addBlankItem } = useUploadDraftStore();

  const [draftId, setDraftId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [manufacturer, setManufacturer] = useState('');
  const [generic, setGeneric] = useState('');
  const [dosage, setDosage] = useState('');
  const [frequency, setFrequency] = useState('Once daily');
  const [instructions, setInstructions] = useState('');

  const [suggestions, setSuggestions] = useState<MedicineRecord[]>([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    const existing = params.id ? items.find((i) => i.id === params.id) : null;

    if (existing) {
      setDraftId(existing.id);
      setName(existing.match.medicine?.name ?? '');
      setManufacturer(existing.match.medicine?.manufacturer ?? '');
      setGeneric(existing.match.medicine?.generic.join(', ') ?? '');
      setDosage(existing.match.query.dosage ?? '');
      setFrequency(existing.match.query.frequency ?? 'Once daily');
      setInstructions(existing.match.query.instructions ?? '');
    } else {
      setDraftId(addBlankItem());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (name.trim().length < 2) {
      setSuggestions([]);
      return;
    }

    setSearching(true);
    const timeout = setTimeout(async () => {
      try {
        const results = await searchMedicines(name);
        setSuggestions(results);
      } finally {
        setSearching(false);
      }
    }, 300);

    return () => clearTimeout(timeout);
  }, [name]);

  function selectSuggestion(record: MedicineRecord) {
    setName(record.name);
    setManufacturer(record.manufacturer);
    setGeneric(record.generic.join(', '));
    setSuggestions([]);
  }

  function handleDone() {
    if (!draftId) return;

    updateItem(draftId, {
      medicine: {
        id: draftId,
        name: name.trim(),
        manufacturer: manufacturer.trim(),
        packSize: '',
        generic: generic
          .split(',')
          .map((g) => g.trim())
          .filter(Boolean),
        strengths: [],
        discontinued: false,
      },
      query: { name: name.trim(), dosage, frequency, instructions, confidence: 1 },
      confidence: 100,
      reason: 'Manually entered',
    });

    router.back();
  }

  return (
    <SafeAreaView className="flex-1 bg-canvas" edges={['left', 'right', 'bottom']}>
      <Stack.Screen
        options={{
          headerRight: () => (
            <Pressable onPress={handleDone} hitSlop={10} accessibilityLabel="Done" accessibilityRole="button">
              <Text className="text-[17px] font-semibold text-ink">Done</Text>
            </Pressable>
          ),
        }}
      />
      <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView className="flex-1 px-5 pt-2" contentContainerClassName="pb-10" keyboardShouldPersistTaps="handled">
        <View className="gap-4">
          <View>
            <TextField
              label="Name"
              value={name}
              onChangeText={setName}
              placeholder="Start typing a medicine name..."
            />
            {searching && <ActivityIndicator className="mt-2" color="#171717" />}
            {suggestions.length > 0 && (
              <Card padding="none" className="mt-2 overflow-hidden">
                {suggestions.map((s, index) => (
                  <Pressable
                    key={s.id}
                    onPress={() => selectSuggestion(s)}
                    className={`px-4 py-3 active:bg-neutral-50 ${
                      index < suggestions.length - 1 ? 'border-b border-neutral-100' : ''
                    }`}
                  >
                    <Text className="font-medium text-neutral-900">{s.name}</Text>
                    <Text className="text-sm text-neutral-500">
                      {[s.manufacturer, s.generic.join(', ')].filter(Boolean).join(' • ')}
                    </Text>
                  </Pressable>
                ))}
              </Card>
            )}
          </View>

          <TextField label="Manufacturer" value={manufacturer} onChangeText={setManufacturer} />

          <TextField
            label="Generic composition (comma separated)"
            value={generic}
            onChangeText={setGeneric}
          />

          <TextField label="Dosage" value={dosage} onChangeText={setDosage} placeholder="e.g. 500mg" />

          <View>
            <Text className="mb-1.5 text-[13px] font-medium text-neutral-700">Frequency</Text>
            <View className="flex-row flex-wrap items-center gap-2">
              {FREQUENCY_OPTIONS.map((option) => (
                <Pressable
                  key={option}
                  onPress={() => setFrequency(option)}
                  className={`rounded-full border px-4 py-2 ${
                    frequency === option ? 'border-ink bg-ink' : 'border-neutral-200 bg-white'
                  }`}
                >
                  <Text className={frequency === option ? 'text-white' : 'text-neutral-900'}>{option}</Text>
                </Pressable>
              ))}
            </View>
          </View>

          <TextField
            label="Instructions"
            value={instructions}
            onChangeText={setInstructions}
            placeholder="e.g. Take after meals"
          />
        </View>
      </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
