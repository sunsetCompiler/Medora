import { useEffect, useState } from 'react';
import { View, Text, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams } from 'expo-router';
import { TriangleAlert as AlertTriangle, PackageX, Sparkles } from 'lucide-react-native';

import { useMedicationStore } from '@/lib/stores/medication-store';
import { analyzeSafety } from '@/lib/api/safety';
import { askMedoraAboutMedicine } from '@/lib/assistant/askMedoraAboutMedicine';
import type { IngredientLabelResult } from '@/lib/api/types';
import { Card, EmptyState, Skeleton, ReadingText, Button } from '@/components/ui';

export default function MedicineDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { medicines, schedule, interactions } = useMedicationStore();

  const medicine = medicines.find((m) => m.id === id);
  const scheduleEntry = schedule.find((s) => s.medicationId === id);
  const findings = interactions.filter((i) => medicine && i.medicineNames.includes(medicine.name));

  const [warnings, setWarnings] = useState<IngredientLabelResult[]>([]);
  const [loadingWarnings, setLoadingWarnings] = useState(true);

  useEffect(() => {
    if (!medicine?.generic.length) {
      setLoadingWarnings(false);
      return;
    }
    analyzeSafety(medicine.generic)
      .then(setWarnings)
      .finally(() => setLoadingWarnings(false));
  }, [medicine]);

  if (!medicine) {
    return (
      <SafeAreaView className="flex-1 bg-canvas px-5 pt-6" edges={['left', 'right', 'bottom']}>
        <EmptyState
          icon={PackageX}
          title="Medicine not found"
          message="This medicine may have been removed from your active list."
        />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-canvas" edges={['left', 'right', 'bottom']}>
      <ScrollView className="flex-1 px-5 pt-4" contentContainerClassName="pb-10" showsVerticalScrollIndicator={false}>
        <ReadingText baseSize={26} className="font-bold tracking-tight text-neutral-900">
          {medicine.name}
        </ReadingText>
        <Text className="mt-1 text-[15px] text-neutral-500">{medicine.manufacturer}</Text>

        {medicine.generic.length > 0 && (
          <View className="mt-3 flex-row flex-wrap items-center gap-2">
            {medicine.generic.map((g) => (
              <View key={g} className="rounded-full bg-neutral-100 px-3 py-1">
                <Text className="text-sm text-neutral-700">{g}</Text>
              </View>
            ))}
          </View>
        )}

        <View className="mt-4">
          <Button
            label="Learn More"
            variant="secondary"
            size="md"
            fullWidth={false}
            icon={<Sparkles size={15} color="#171717" />}
            onPress={() => askMedoraAboutMedicine(medicine.name)}
          />
        </View>

        <Card className="mt-6">
          <Text className="text-[13px] font-semibold text-neutral-600">Dosage & instructions</Text>
          <ReadingText baseSize={15} className="mt-2 text-neutral-700">
            {[medicine.dosage, medicine.frequency, medicine.duration].filter(Boolean).join(' • ')}
          </ReadingText>
          {medicine.instructions ? (
            <ReadingText baseSize={15} className="mt-1 text-neutral-600">
              {medicine.instructions}
            </ReadingText>
          ) : null}
        </Card>

        {scheduleEntry && (
          <Card className="mt-4">
            <Text className="text-[13px] font-semibold text-neutral-600">Scheduling</Text>
            <ReadingText baseSize={15} className="mt-2 text-neutral-700">
              {scheduleEntry.flexible
                ? 'As needed'
                : scheduleEntry.slots.map((s) => `${s.label} ${s.time}`).join(' · ')}
            </ReadingText>
            <ReadingText baseSize={15} className="mt-1 text-neutral-500">
              {scheduleEntry.explanation}
            </ReadingText>
          </Card>
        )}

        {findings.length > 0 && (
          <View className="mt-4 gap-2">
            {findings.map((f, idx) => (
              <View
                key={idx}
                className={`flex-row items-start gap-2 rounded-2xl p-4 ${
                  f.classification === 'timing-resolvable' ? 'bg-green-50' : 'bg-amber-50'
                }`}
              >
                <AlertTriangle
                  size={16}
                  color={f.classification === 'timing-resolvable' ? '#16a34a' : '#b45309'}
                  style={{ marginTop: 2 }}
                />
                <View className="flex-1">
                  <ReadingText baseSize={15} className="text-neutral-800">
                    {f.explanation}
                  </ReadingText>
                  {f.resolution && (
                    <ReadingText baseSize={15} className="mt-1 font-medium text-neutral-800">
                      {f.resolution}
                    </ReadingText>
                  )}
                </View>
              </View>
            ))}
          </View>
        )}

        <View className="mt-4">
          <Text className="text-[13px] font-semibold text-neutral-600">Official label information</Text>
          {loadingWarnings ? (
            <View className="mt-3 gap-3">
              <Skeleton className="h-20 w-full rounded-card" />
            </View>
          ) : (
            warnings
              .filter((w) => w.found)
              .map((w) => (
                <Card key={w.ingredient} className="mt-3">
                  <ReadingText baseSize={15} className="font-medium text-neutral-900">{w.ingredient}</ReadingText>
                  {w.sections.map((section) => (
                    <View key={section.label} className="mt-2">
                      <ReadingText baseSize={13} className="font-semibold text-neutral-600">{section.label}</ReadingText>
                      <ReadingText baseSize={13} baseLineHeight={20} className="mt-1 text-neutral-600">{section.text}</ReadingText>
                    </View>
                  ))}
                </Card>
              ))
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
