import { useEffect, useState } from 'react';
import { View, Text, ScrollView, Pressable, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useNavigation, router } from 'expo-router';
import { Stethoscope, Building2, ClipboardList, Clock, FileX, Trash2, Sparkles } from 'lucide-react-native';

import { useAuthStore } from '@/lib/stores/auth-store';
import { useMedicationStore } from '@/lib/stores/medication-store';
import { usePrescriptionHistoryStore } from '@/lib/stores/prescription-history-store';
import { askMedoraAboutMedicine } from '@/lib/assistant/askMedoraAboutMedicine';
import { getPrescriptionById, deletePrescriptionCascade, type PrescriptionRecord } from '@/lib/firebase/firestore';
import { Card, EmptyState, Skeleton, ReadingText, CachedImage } from '@/components/ui';

export default function PrescriptionDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const user = useAuthStore((s) => s.user);
  const loadMedicines = useMedicationStore((s) => s.loadMedicines);
  const removeHistoryRecord = usePrescriptionHistoryStore((s) => s.removeRecord);
  const navigation = useNavigation();
  const [record, setRecord] = useState<PrescriptionRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [showOcr, setShowOcr] = useState(false);

  useEffect(() => {
    if (!user || !id) return;
    getPrescriptionById(user.uid, id)
      .then(setRecord)
      .finally(() => setLoading(false));
  }, [user, id]);

  function handleDeletePress() {
    if (!user || !record) return;

    Alert.alert(
      'Delete Prescription',
      'Are you sure you want to delete this prescription? This action cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            // Cascade: removes the prescription doc AND every active
            // medicine imported from it. Reloading the medication
            // store afterward regenerates the schedule and reminders
            // from whatever medicines remain, so nothing orphaned is
            // left in the schedule or as a stale local notification.
            await deletePrescriptionCascade(user.uid, record.id);
            removeHistoryRecord(record.id);
            await loadMedicines(user.uid);
            router.back();
          },
        },
      ]
    );
  }

  useEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <Pressable
          onPress={handleDeletePress}
          hitSlop={8}
          accessibilityLabel="Delete this prescription"
          accessibilityRole="button"
          className="h-9 w-9 items-center justify-center rounded-full active:bg-neutral-100"
        >
          <Trash2 size={20} color="#dc2626" />
        </Pressable>
      ),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigation, record, user]);

  return (
    <SafeAreaView className="flex-1 bg-canvas" edges={['left', 'right', 'bottom']}>
      <ScrollView className="flex-1 px-5 pt-4" contentContainerClassName="pb-10" showsVerticalScrollIndicator={false}>
        {loading ? (
          <View className="gap-4">
            <Skeleton className="h-56 w-full rounded-hero" />
            <Skeleton className="h-24 w-full rounded-card" />
            <Skeleton className="h-24 w-full rounded-card" />
          </View>
        ) : !record ? (
          <EmptyState
            icon={FileX}
            title="Prescription not found"
            message="This prescription may have been removed."
          />
        ) : (
          <>
            <Text className="text-[26px] font-bold tracking-tight text-neutral-900">
              Prescription details
            </Text>

            {record.imageUrl && (
              <CachedImage source={{ uri: record.imageUrl }} className="mt-5 h-56 w-full rounded-hero" contentFit="contain" />
            )}

            {(record.doctorName || record.clinicName || record.diagnosis) && (
              <Card className="mt-5 gap-2.5">
                {record.doctorName && (
                  <View className="flex-row items-center gap-2">
                    <Stethoscope size={16} color="#a3a3a3" />
                    <Text className="text-[15px] text-neutral-700">{record.doctorName}</Text>
                  </View>
                )}
                {record.clinicName && (
                  <View className="flex-row items-center gap-2">
                    <Building2 size={16} color="#a3a3a3" />
                    <Text className="text-[15px] text-neutral-700">{record.clinicName}</Text>
                  </View>
                )}
                {record.diagnosis && (
                  <View className="flex-row items-center gap-2">
                    <ClipboardList size={16} color="#a3a3a3" />
                    <Text className="text-[15px] text-neutral-700">{record.diagnosis}</Text>
                  </View>
                )}
              </Card>
            )}

            {record.safetySummary && (
              <Card className="mt-4">
                <Text className="text-[13px] font-semibold text-neutral-600">Safety summary</Text>
                <ReadingText baseSize={15} baseLineHeight={20} className="mt-2 text-neutral-700">
                  {record.safetySummary}
                </ReadingText>
              </Card>
            )}

            <View className="mt-6 gap-3">
              <Text className="text-xl font-semibold text-neutral-900">Medicines</Text>
              {record.medicines.map((med, idx) => {
                const scheduleEntry = record.schedule[idx];
                return (
                  <Card key={idx}>
                    <ReadingText baseSize={18} className="font-semibold text-neutral-900">
                      {med.name}
                    </ReadingText>
                    <Text className="mt-1 text-sm text-neutral-500">{med.manufacturer}</Text>
                    <ReadingText baseSize={15} className="mt-2 text-neutral-700">
                      {[med.dosage, med.frequency, med.duration].filter(Boolean).join(' • ')}
                    </ReadingText>
                    {scheduleEntry && (
                      <View className="mt-3 flex-row items-start gap-2 rounded-xl bg-neutral-50 p-3">
                        <Clock size={14} color="#a3a3a3" style={{ marginTop: 2 }} />
                        <View className="flex-1">
                          <ReadingText baseSize={14} className="text-neutral-600">
                            {scheduleEntry.flexible
                              ? 'As needed'
                              : scheduleEntry.slots.map((s) => `${s.label} ${s.time}`).join(' · ')}
                          </ReadingText>
                          <ReadingText baseSize={14} className="mt-1 text-neutral-500">
                            {scheduleEntry.explanation}
                          </ReadingText>
                        </View>
                      </View>
                    )}
                    <Pressable
                      onPress={() => askMedoraAboutMedicine(med.name)}
                      hitSlop={6}
                      className="mt-3 flex-row items-center gap-1.5 self-start"
                    >
                      <Sparkles size={13} color="#171717" />
                      <Text className="text-[12.5px] font-semibold text-neutral-900">Learn More</Text>
                    </Pressable>
                  </Card>
                );
              })}
            </View>

            <Pressable onPress={() => setShowOcr((v) => !v)} className="mt-6" hitSlop={8}>
              <Text className="text-[15px] font-medium text-neutral-500 underline">
                {showOcr ? 'Hide' : 'Show'} raw scanned text
              </Text>
            </Pressable>
            {showOcr && (
              <Card className="mt-3">
                <ReadingText baseSize={15} baseLineHeight={20} className="text-neutral-600">
                  {record.ocrText}
                </ReadingText>
              </Card>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
