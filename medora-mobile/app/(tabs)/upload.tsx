import { useState } from 'react';
import { View, Text, Image, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { Camera, Image as ImageIcon, ScanLine, Sparkles, Database, ShieldCheck, CalendarClock } from 'lucide-react-native';

import { useUploadDraftStore } from '@/lib/stores/upload-draft-store';
import { Button, PageHeading, ErrorBanner, Card } from '@/components/ui';

const HOW_IT_WORKS = [
  { icon: Sparkles, text: 'AI reads your prescription.' },
  { icon: Database, text: 'Medicines are matched against a verified medicine database.' },
  { icon: ShieldCheck, text: 'Potential timing conflicts are analyzed to improve medication safety.' },
  { icon: CalendarClock, text: 'A personalized medication schedule is generated for you.' },
];

export default function UploadScreen() {
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState('');
  const setImage = useUploadDraftStore((s) => s.setImage);

  async function handleCamera() {
    setError('');
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      setError('Camera permission is required to scan a prescription. You can enable it in Settings.');
      return;
    }

    const result = await ImagePicker.launchCameraAsync({
      quality: 0.9,
      base64: false,
    });

    if (!result.canceled && result.assets[0]) {
      setPreview(result.assets[0].uri);
    }
  }

  async function handleGallery() {
    setError('');
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setError('Photo library permission is required to choose a prescription image.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.9,
    });

    if (!result.canceled && result.assets[0]) {
      setPreview(result.assets[0].uri);
    }
  }

  function handleContinue() {
    if (!preview) return;
    setImage(preview);
    router.push('/upload/camera-processing');
  }

  return (
    <SafeAreaView className="flex-1 bg-canvas" edges={['top', 'left', 'right']}>
      <ScrollView className="flex-1 px-5" contentContainerClassName="pb-10" showsVerticalScrollIndicator={false}>
        <View className="mt-3">
          <PageHeading
            kicker="ADD PRESCRIPTION"
            title="Scan your prescription"
            subtitle="Take a photo or choose an existing image of a printed prescription."
          />
        </View>

        <View className="mt-8 items-center rounded-hero border-2 border-dashed border-neutral-300 bg-white p-10">
          {preview ? (
            <Image source={{ uri: preview }} className="h-56 w-full rounded-2xl" resizeMode="contain" />
          ) : (
            <View className="h-14 w-14 items-center justify-center rounded-full bg-neutral-100">
              <ScanLine size={26} color="#a3a3a3" />
            </View>
          )}

          <View className="mt-8 w-full flex-row items-center justify-center gap-3">
            <View className="flex-1">
              <Button label="Camera" icon={<Camera size={17} color="white" />} onPress={handleCamera} />
            </View>
            <View className="flex-1">
              <Button
                label="Gallery"
                variant="secondary"
                icon={<ImageIcon size={17} color="#171717" />}
                onPress={handleGallery}
              />
            </View>
          </View>
        </View>

        {error ? (
          <View className="mt-4">
            <ErrorBanner message={error} />
          </View>
        ) : null}

        {preview ? (
          <View className="mt-6">
            <Button label="Read Prescription" onPress={handleContinue} />
          </View>
        ) : null}

        <View className="mt-6">
          <Card>
            <Text className="text-[13px] font-semibold uppercase tracking-[1.5px] text-neutral-500">
              How Medora Works
            </Text>
            <View className="mt-3 gap-3">
              {HOW_IT_WORKS.map((item) => (
                <View key={item.text} className="flex-row items-center gap-3">
                  <View className="h-8 w-8 items-center justify-center rounded-full bg-neutral-100">
                    <item.icon size={15} color="#171717" />
                  </View>
                  <Text className="flex-1 text-[14px] leading-5 text-neutral-600">{item.text}</Text>
                </View>
              ))}
            </View>
          </Card>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
