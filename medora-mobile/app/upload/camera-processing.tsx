import { useEffect, useState } from 'react';
import { View, Text, ActivityIndicator, Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { File } from 'expo-file-system';
import { ScanText, Sparkles, Pill, X } from 'lucide-react-native';

import { useUploadDraftStore } from '@/lib/stores/upload-draft-store';
import { extractTextFromImage } from '@/lib/api/ocr';
import { extractMedicineLines, matchMedicineLines } from '@/lib/api/medicines';
import { ApiError } from '@/lib/api/client';
import { Button, ErrorBanner } from '@/components/ui';

type Step = 'ocr' | 'extracting' | 'matching' | 'done';

const STEPS: { key: Step; label: string; icon: typeof ScanText }[] = [
  { key: 'ocr', label: 'Reading your prescription', icon: ScanText },
  { key: 'extracting', label: 'Understanding the details', icon: Sparkles },
  { key: 'matching', label: 'Matching with the database', icon: Pill },
];

export default function ProcessingScreen() {
  const { imageUri, setExtraction, setMatches } = useUploadDraftStore();
  const [step, setStep] = useState<Step>('ocr');
  const [error, setError] = useState('');

  async function runPipeline() {
    if (!imageUri) {
      router.replace('/(tabs)/upload');
      return;
    }

    setError('');

    try {
      setStep('ocr');
      const base64 = await new File(imageUri).base64();
      const ocrText = await extractTextFromImage(base64);

      setStep('extracting');
      const { lines, meta } = await extractMedicineLines(ocrText);

      if (!lines.length) {
        setError(
          "We couldn't confidently detect any medicines in this photo. Try a clearer, well-lit shot of a printed prescription."
        );
        return;
      }

      setStep('matching');
      const matches = await matchMedicineLines(lines);

      setExtraction(ocrText, meta);
      setMatches(matches);

      setStep('done');
      router.replace('/upload/review');
    } catch (err) {
      const message =
        err instanceof ApiError
          ? err.message
          : 'Something went wrong while reading your prescription. Please try again.';
      setError(message);
    }
  }

  useEffect(() => {
    runPipeline();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const activeIndex = STEPS.findIndex((s) => s.key === step);

  return (
    <SafeAreaView className="flex-1 bg-canvas">
      <View className="flex-row items-center justify-end px-5 pt-2">
        <Pressable
          onPress={() => router.replace('/(tabs)/upload')}
          hitSlop={10}
          className="h-9 w-9 items-center justify-center rounded-full bg-white active:bg-neutral-100"
        >
          <X size={18} color="#171717" />
        </Pressable>
      </View>

      <View className="flex-1 items-center justify-center px-8">
        {error ? (
          <View className="w-full items-center gap-5">
            <ErrorBanner message={error} />
            <Button label="Try Again" onPress={() => router.replace('/(tabs)/upload')} />
          </View>
        ) : (
          <View className="w-full items-center rounded-hero bg-white p-10">
            <ActivityIndicator size="large" color="#171717" />
            <Text className="mt-6 text-center text-xl font-semibold text-neutral-900">
              {STEPS[activeIndex]?.label ?? 'Processing...'}
            </Text>
            <Text className="mt-2 text-center text-[14px] text-neutral-500">
              This usually takes just a few seconds.
            </Text>

            <View className="mt-8 flex-row items-center gap-4">
              {STEPS.map((s, index) => {
                const Icon = s.icon;
                const isDone = index < activeIndex;
                const isActive = index === activeIndex;
                return (
                  <View
                    key={s.key}
                    className={`h-11 w-11 items-center justify-center rounded-full ${
                      isActive ? 'bg-ink' : isDone ? 'bg-green-100' : 'bg-neutral-100'
                    }`}
                  >
                    <Icon size={20} color={isActive ? 'white' : isDone ? '#16a34a' : '#a3a3a3'} />
                  </View>
                );
              })}
            </View>
          </View>
        )}
      </View>
    </SafeAreaView>
  );
}
