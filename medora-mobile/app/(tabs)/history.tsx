import { useCallback } from 'react';
import { View, Text, FlatList, Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useFocusEffect } from '@react-navigation/native';
import { FileText, ChevronRight, Pill } from 'lucide-react-native';

import { useAuthStore } from '@/lib/stores/auth-store';
import { usePrescriptionHistoryStore } from '@/lib/stores/prescription-history-store';
import { Card, PageHeading, EmptyState, SkeletonList, FadeIn, ReadingText, CachedImage } from '@/components/ui';

export default function HistoryScreen() {
  const user = useAuthStore((s) => s.user);
  const { records, isLoading, load } = usePrescriptionHistoryStore();

  // Re-fetches every time this tab regains focus — not just on first
  // mount — so returning here after adding a new prescription always
  // shows the current list, with no manual pull-to-refresh needed.
  // Deletions feel instant regardless of this refetch's timing: the
  // detail screen removes the record from this same shared store the
  // moment the delete succeeds (see app/history/[id].tsx), so the list
  // is already correct here before this effect's refetch even resolves.
  useFocusEffect(
    useCallback(() => {
      if (!user) return;
      load(user.uid);
    }, [user, load])
  );

  return (
    <SafeAreaView className="flex-1 bg-canvas" edges={['top', 'left', 'right']}>
      <View className="flex-1 px-5">
        <View className="mt-3">
          <PageHeading kicker="HISTORY" title="Prescription history" />
        </View>

        {isLoading && records.length === 0 ? (
          <View className="mt-6">
            <SkeletonList count={4} />
          </View>
        ) : (
          <FlatList
            className="mt-6"
            contentContainerClassName="pb-10"
            data={records}
            keyExtractor={(item) => item.id}
            showsVerticalScrollIndicator={false}
            ListEmptyComponent={
              <EmptyState
                icon={FileText}
                title="No prescriptions yet"
                message="Scanned prescriptions show up here, with the full detail behind every scan."
                actionLabel="Scan a prescription"
                onAction={() => router.push('/(tabs)/upload')}
              />
            }
            ItemSeparatorComponent={() => <View className="h-3" />}
            renderItem={({ item, index }) => (
              <FadeIn index={index}>
              <Pressable onPress={() => router.push({ pathname: '/history/[id]', params: { id: item.id } })}>
                <Card padding="sm" className="flex-row items-center gap-4">
                  {item.imageUrl ? (
                    <CachedImage source={{ uri: item.imageUrl }} className="h-14 w-14 rounded-2xl" />
                  ) : (
                    <View className="h-14 w-14 items-center justify-center rounded-2xl bg-neutral-100">
                      <Pill size={22} color="#a3a3a3" />
                    </View>
                  )}
                  <View className="flex-1">
                    <Text className="text-sm text-neutral-500">
                      {item.uploadedAt?.toDate ? item.uploadedAt.toDate().toLocaleDateString() : ''}
                    </Text>
                    <ReadingText
                      baseSize={15}
                      className="mt-0.5 font-medium text-neutral-900"
                      numberOfLines={1}
                    >
                      {item.medicines.map((m) => m.name).join(', ') || 'No medicines detected'}
                    </ReadingText>
                  </View>
                  <ChevronRight size={18} color="#a3a3a3" />
                </Card>
              </Pressable>
              </FadeIn>
            )}
          />
        )}
      </View>
    </SafeAreaView>
  );
}
