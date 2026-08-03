import { useState } from 'react';
import { View, Text, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Pencil, Trash2, Plus, Check } from 'lucide-react-native';
import * as Crypto from 'expo-crypto';

import { useUploadDraftStore } from '@/lib/stores/upload-draft-store';
import { useAuthStore } from '@/lib/stores/auth-store';
import { useMedicationStore } from '@/lib/stores/medication-store';
import { generateSchedule } from '@/lib/api/schedule';
import { savePrescription } from '@/lib/firebase/firestore';
import { uploadPrescriptionImage } from '@/lib/firebase/storage';
import type { Medicine } from '@/lib/api/types';
import { Card, Badge, confidenceTone, Button, ErrorBanner, EmptyState, PageHeading, FadeIn, SuccessOverlay, ReadingText } from '@/components/ui';

export default function ReviewScreen() {
  const { items, ocrText, meta, imageUri, removeItem, reset } = useUploadDraftStore();
  const user = useAuthStore((s) => s.user);
  const addMedicines = useMedicationStore((s) => s.addMedicines);

  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState('');
  const [showSuccess, setShowSuccess] = useState(false);
  const [imageUploadFailed, setImageUploadFailed] = useState(false);

  async function handleConfirm() {
    if (!user) return;

    const incomplete = items.some((item) => !item.match.medicine?.name.trim());
    if (incomplete) {
      setError('Please give every medicine a name before confirming.');
      return;
    }

    setError('');
    setConfirming(true);

    try {
      const medicines: Medicine[] = items.map((item) => ({
        id: Crypto.randomUUID(),
        name: item.match.medicine!.name,
        manufacturer: item.match.medicine!.manufacturer,
        generic: item.match.medicine!.generic,
        dosage: item.match.query.dosage ?? '',
        frequency: item.match.query.frequency ?? 'Once daily',
        duration: item.match.query.duration,
        instructions: item.match.query.instructions ?? '',
        confidence: item.match.confidence,
        reason: item.match.reason,
        completed: false,
      }));

      const scheduleResult = await generateSchedule(
        medicines.map((m) => ({
          id: m.id,
          name: m.name,
          generic: m.generic,
          frequency: m.frequency,
          instructions: m.instructions,
        }))
      );

      // Image upload failing shouldn't block saving the prescription data
      // itself (the medicines/schedule are the part that actually drives
      // reminders), but the user must be told — previously this failure
      // was swallowed entirely and "Medicines saved" was shown regardless,
      // so a network drop or backgrounded upload silently lost the photo
      // with no indication anything had gone wrong. See imageUploadFailed
      // below, surfaced via the SuccessOverlay's message.
      let imageUrl: string | undefined;
      let didImageUploadFail = false;
      if (imageUri) {
        try {
          imageUrl = await uploadPrescriptionImage(user.uid, imageUri);
        } catch {
          didImageUploadFail = true;
        }
      }
      setImageUploadFailed(didImageUploadFail);

      const prescriptionId = await savePrescription(user.uid, {
        imageUrl,
        ocrText,
        meta,
        medicines,
        schedule: scheduleResult.schedule,
        interactions: scheduleResult.interactions,
        safetySummary: scheduleResult.safetySummary,
      });

      await addMedicines(
        user.uid,
        medicines.map((medicine) => ({ ...medicine, prescriptionId }))
      );

      setShowSuccess(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save your medicines. Please try again.');
    } finally {
      setConfirming(false);
    }
  }

  function handleSuccessDone() {
    reset();
    router.replace('/(tabs)');
  }

  return (
    <SafeAreaView className="flex-1 bg-canvas" edges={['left', 'right', 'bottom']}>
      <View className="flex-1">
      <ScrollView className="flex-1 px-5" contentContainerClassName="pb-10" showsVerticalScrollIndicator={false}>
        <View className="mt-4">
          <PageHeading
            kicker="REVIEW"
            title="Confirm your medicines"
            subtitle="We detected the following medicines. Review each one before importing it."
          />
        </View>

        <View className="mt-6 gap-4">
          {items.length === 0 && (
            <EmptyState
              icon={Plus}
              title="No medicines to review"
              message="Add one manually below to get started."
            />
          )}

          {items.map((item, index) => (
            <FadeIn key={item.id} index={index}>
            <Card>
              <View className="flex-row items-start justify-between gap-3">
                <View className="flex-1">
                  <ReadingText baseSize={18} className="font-semibold text-neutral-900">
                    {item.match.medicine?.name || 'Untitled medicine'}
                  </ReadingText>
                  {item.match.medicine?.manufacturer ? (
                    <Text className="mt-1 text-[15px] text-neutral-500">
                      {item.match.medicine.manufacturer}
                    </Text>
                  ) : null}
                  {item.match.medicine?.generic && item.match.medicine.generic.length > 0 && (
                    <View className="mt-2 flex-row flex-wrap items-center gap-1.5">
                      {item.match.medicine.generic.map((g) => (
                        <View key={g} className="rounded-full bg-neutral-100 px-2.5 py-1">
                          <Text className="text-xs text-neutral-700">{g}</Text>
                        </View>
                      ))}
                    </View>
                  )}
                  <ReadingText baseSize={15} className="mt-2 text-neutral-600">
                    {[item.match.query.dosage, item.match.query.frequency, item.match.query.duration]
                      .filter(Boolean)
                      .join(' • ')}
                  </ReadingText>
                  <ReadingText baseSize={14} className="mt-2 italic text-neutral-500">
                    {item.match.reason}
                  </ReadingText>
                </View>
                <Badge label={`${item.match.confidence}%`} tone={confidenceTone(item.match.confidence)} />
              </View>

              <View className="mt-4 flex-row items-center gap-3">
                <View className="flex-1">
                  <Button
                    label="Edit"
                    variant="secondary"
                    size="md"
                    icon={<Pencil size={14} color="#171717" />}
                    onPress={() => router.push({ pathname: '/upload/medicine-editor', params: { id: item.id } })}
                  />
                </View>
                <View className="flex-1">
                  <Button
                    label="Delete"
                    variant="destructive"
                    size="md"
                    icon={<Trash2 size={14} color="#dc2626" />}
                    onPress={() => removeItem(item.id)}
                  />
                </View>
              </View>
            </Card>
            </FadeIn>
          ))}
        </View>

        <View className="mt-5">
          <Button
            label="Add Medicine"
            variant="secondary"
            icon={<Plus size={17} color="#171717" />}
            onPress={() => router.push('/upload/medicine-editor')}
          />
        </View>

        {error ? (
          <View className="mt-4">
            <ErrorBanner message={error} />
          </View>
        ) : null}

        <View className="mt-6">
          <Button
            label={confirming ? 'Saving...' : 'Confirm & Generate Schedule'}
            icon={!confirming ? <Check size={18} color="white" /> : undefined}
            loading={confirming}
            disabled={items.length === 0}
            onPress={handleConfirm}
          />
        </View>
      </ScrollView>
      {showSuccess ? (
        <SuccessOverlay
          title="Medicines saved"
          message={
            imageUploadFailed
              ? 'Your schedule and reminders are ready. The prescription photo itself did not upload — your medicine details were saved without it.'
              : 'Your schedule and reminders are ready.'
          }
          holdMs={imageUploadFailed ? 2400 : undefined}
          onDone={handleSuccessDone}
        />
      ) : null}
      </View>
    </SafeAreaView>
  );
}
