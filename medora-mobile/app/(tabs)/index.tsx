import { useEffect, useState } from 'react';
import { View, Text, ScrollView, Pressable, RefreshControl, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Pill, Upload, ChevronRight, Clock3, Check, Trash2, PlusCircle, Stethoscope, Heart, PackageOpen } from 'lucide-react-native';

import { useAuthStore, useUserRole } from '@/lib/stores/auth-store';
import { useMedicationStore } from '@/lib/stores/medication-store';
import { useAppointmentStore, getNextUpcomingAppointment } from '@/lib/stores/appointment-store';
import { getNextRefillReminderDate } from '@/lib/notifications/refill-reminder';
import { askMedoraAboutMedicine } from '@/lib/assistant/askMedoraAboutMedicine';
import { CaregiverDashboardScreen } from '@/app/caregiver-dashboard';
import {
  Card,
  SectionLabel,
  PageHeading,
  SkeletonHero,
  SkeletonList,
  FadeIn,
  ReadingText,
  DisplaySizeMenu,
  Button,
  EmptyState,
} from '@/components/ui';

export default function DashboardScreen() {
  const user = useAuthStore((s) => s.user);
  const role = useUserRole();
  const { medicines, schedule, safetySummary, isLoading, loadMedicines, toggleCompleted, removeMedicine } =
    useMedicationStore();
  const { appointments, load: loadAppointments } = useAppointmentStore();
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    // Professional caregivers don't get a personal patient home — their
    // Home tab shows their patients instead (Part 12). Skipping the
    // load below for them avoids fetching/rendering "their own"
    // (nonexistent) medicine list at all.
    if (user && role !== 'caregiver') {
      loadMedicines(user.uid);
      loadAppointments(user.uid);
    }
  }, [user, role, loadMedicines, loadAppointments]);

  if (role === 'caregiver') {
    return <CaregiverDashboardScreen />;
  }

  async function handleRefresh() {
    if (!user) return;
    setRefreshing(true);
    await loadMedicines(user.uid);
    setRefreshing(false);
  }

  function handleDeleteMedicine(medicineId: string, medicineName: string) {
    if (!user) return;
    Alert.alert(
      'Remove Medicine',
      `Remove ${medicineName} from your schedule and reminders? This cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: () => removeMedicine(user.uid, medicineId),
        },
      ]
    );
  }

  const completed = medicines.filter((m) => m.completed).length;
  const total = medicines.length;
  const remaining = total - completed;
  const nextMedicine = medicines.find((m) => !m.completed);
  const firstName = (user?.displayName || 'there').split(' ')[0];
  const showSkeleton = isLoading && !refreshing && medicines.length === 0;
  const upcomingAppointment = getNextUpcomingAppointment(appointments);
  const refillDate = total > 0 ? getNextRefillReminderDate() : null;

  // Soonest upcoming reminder time across every non-flexible slot for
  // medicines not yet marked taken today — distinct from "next
  // medicine" above (which is just the first incomplete one in list
  // order), this is the actual next clock time a reminder will fire.
  const nextReminderTime = (() => {
    const now = new Date();
    const nowMinutes = now.getHours() * 60 + now.getMinutes();
    let soonest: string | null = null;
    let soonestMinutes = Infinity;

    for (const entry of schedule) {
      if (entry.flexible) continue;
      const medicine = medicines.find((m) => m.id === entry.medicationId);
      if (!medicine || medicine.completed) continue;
      for (const slot of entry.slots) {
        const [h, m] = slot.time.split(':').map(Number);
        const minutes = h * 60 + m;
        const delta = minutes >= nowMinutes ? minutes - nowMinutes : minutes + 1440 - nowMinutes;
        if (delta < soonestMinutes) {
          soonestMinutes = delta;
          soonest = slot.time;
        }
      }
    }
    return soonest;
  })();

  return (
    <SafeAreaView className="flex-1 bg-canvas" edges={['top', 'left', 'right']}>
      <ScrollView
        className="flex-1 px-5"
        contentContainerClassName="pb-10"
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor="#171717" />
        }
        showsVerticalScrollIndicator={false}
      >
        <View className="mt-3 flex-row items-center justify-between">
          <PageHeading kicker="WELCOME BACK" title={firstName} />
          <DisplaySizeMenu />
        </View>

        {showSkeleton ? (
          <View className="mt-7 gap-4">
            <SkeletonHero />
            <SkeletonList count={2} />
          </View>
        ) : total === 0 ? (
          <View className="mt-7">
            <EmptyState
              icon={Pill}
              title="No medicines yet"
              message="Scan a prescription or add a medicine directly to start tracking your schedule and reminders."
              actionLabel="Add Medicine"
              onAction={() => router.push('/add-medicine')}
            />
          </View>
        ) : (
          <>
            <View className="mt-7 rounded-hero bg-ink p-7">
              <SectionLabel>TODAY&apos;S PROGRESS</SectionLabel>
              <Text className="mt-3 text-5xl font-bold text-white">
                {completed} / {total}
              </Text>
              <View className="mt-5 h-2.5 overflow-hidden rounded-full bg-white/10">
                <View
                  className="h-full rounded-full bg-green-400"
                  style={{ width: total === 0 ? '0%' : `${(completed / total) * 100}%` }}
                />
              </View>
              <Text className="mt-4 text-[15px] text-neutral-300">
                {total === 0
                  ? 'No medicines imported yet.'
                  : `${completed} completed · ${remaining} remaining today${
                      nextReminderTime ? ` · next at ${nextReminderTime}` : ''
                    }`}
              </Text>
            </View>

            <Card className="mt-5">
              <View className="flex-row items-center gap-3">
                <View className="h-11 w-11 items-center justify-center rounded-full bg-green-50">
                  <Pill color="#16a34a" size={20} />
                </View>
                <View className="flex-1">
                  <SectionLabel>NEXT MEDICINE</SectionLabel>
                  <ReadingText baseSize={20} className="mt-1 font-semibold text-neutral-900">
                    {nextMedicine ? nextMedicine.name : "You're all done today"}
                  </ReadingText>
                  {nextMedicine ? (
                    <ReadingText baseSize={15} className="mt-0.5 text-neutral-500">
                      {[nextMedicine.dosage, nextMedicine.frequency].filter(Boolean).join(' • ')}
                    </ReadingText>
                  ) : null}
                </View>
              </View>
            </Card>

            {(upcomingAppointment || refillDate) && (
              <View className="mt-4 gap-3">
                {upcomingAppointment && (
                  <Pressable onPress={() => router.push('/appointments')}>
                    <Card className="flex-row items-center gap-3">
                      <View className="h-10 w-10 items-center justify-center rounded-full bg-blue-50">
                        <Stethoscope size={18} color="#2563eb" />
                      </View>
                      <View className="flex-1">
                        <SectionLabel>UPCOMING APPOINTMENT</SectionLabel>
                        <Text className="mt-0.5 text-[15px] font-medium text-neutral-900">
                          Dr. {upcomingAppointment.doctorName}
                          {upcomingAppointment.specialty ? ` · ${upcomingAppointment.specialty}` : ''}
                        </Text>
                        <Text className="text-[13px] text-neutral-500">
                          {(() => {
                            const [y, mo, d] = upcomingAppointment.date.split('-').map(Number);
                            return new Date(y, mo - 1, d).toLocaleDateString(undefined, {
                              weekday: 'short',
                              day: 'numeric',
                              month: 'short',
                            });
                          })()}{' '}
                          · {upcomingAppointment.time}
                        </Text>
                      </View>
                      <ChevronRight size={18} color="#a3a3a3" />
                    </Card>
                  </Pressable>
                )}

                {refillDate && (
                  <Card className="flex-row items-center gap-3">
                    <View className="h-10 w-10 items-center justify-center rounded-full bg-neutral-100">
                      <PackageOpen size={18} color="#171717" />
                    </View>
                    <View className="flex-1">
                      <SectionLabel>MONTHLY REFILL REMINDER</SectionLabel>
                      <Text className="mt-0.5 text-[14px] text-neutral-600">
                        You&apos;ll be reminded to check your medicine supply on{' '}
                        {refillDate.toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}.
                      </Text>
                    </View>
                  </Card>
                )}
              </View>
            )}

            <Pressable onPress={() => router.push('/(tabs)/wellness')} className="mt-4">
              <Card className="flex-row items-center gap-3">
                <View className="h-10 w-10 items-center justify-center rounded-full bg-red-50">
                  <Heart size={18} color="#dc2626" />
                </View>
                <View className="flex-1">
                  <Text className="text-[15px] font-medium text-neutral-900">Today&apos;s Wellness</Text>
                  <Text className="text-[13px] text-neutral-500">Exercise, brain activity, and how you&apos;re feeling</Text>
                </View>
                <ChevronRight size={18} color="#a3a3a3" />
              </Card>
            </Pressable>

            {safetySummary ? (
              <Card className="mt-4">
                <SectionLabel>SAFETY SUMMARY</SectionLabel>
                <ReadingText baseSize={15} baseLineHeight={20} className="mt-2 text-neutral-700">
                  {safetySummary}
                </ReadingText>
              </Card>
            ) : null}

            {medicines.length > 0 && (
              <View className="mt-6">
                <SectionLabel>TODAY&apos;S MEDICINES</SectionLabel>
                <View className="mt-3 gap-3">
                  {medicines.map((medicine, index) => {
                    const entry = schedule.find((s) => s.medicationId === medicine.id);
                    return (
                      <FadeIn key={medicine.id} index={index}>
                      <Pressable
                        onPress={() =>
                          router.push({ pathname: '/medicine/[id]', params: { id: medicine.id } })
                        }
                      >
                        <Card padding="sm" className="flex-row items-center gap-3">
                          <Pressable
                            onPress={(e) => {
                              e.stopPropagation();
                              if (user) toggleCompleted(user.uid, medicine.id);
                            }}
                            hitSlop={8}
                            accessibilityLabel={`Mark ${medicine.name} as taken`}
                            accessibilityRole="checkbox"
                            accessibilityState={{ checked: medicine.completed }}
                            className={`h-8 w-8 items-center justify-center rounded-full border-2 ${
                              medicine.completed
                                ? 'border-green-500 bg-green-500'
                                : 'border-neutral-300 bg-white'
                            }`}
                          >
                            {medicine.completed && <Check size={16} color="white" />}
                          </Pressable>
                          <View className="flex-1">
                            <ReadingText
                              baseSize={15}
                              className={`font-medium ${
                                medicine.completed ? 'text-neutral-400 line-through' : 'text-neutral-900'
                              }`}
                            >
                              {medicine.name}
                            </ReadingText>
                            <ReadingText baseSize={14} className="mt-0.5 text-neutral-500">
                              {entry
                                ? entry.flexible
                                  ? 'As needed'
                                  : entry.slots.map((s) => `${s.label} ${s.time}`).join(' · ')
                                : medicine.frequency}
                            </ReadingText>
                            <Pressable
                              onPress={(e) => {
                                e.stopPropagation();
                                askMedoraAboutMedicine(medicine.name);
                              }}
                              hitSlop={6}
                              className="mt-1 self-start"
                            >
                              <Text className="text-[12.5px] font-semibold text-neutral-900">Learn More</Text>
                            </Pressable>
                          </View>
                          <Pressable
                            onPress={(e) => {
                              e.stopPropagation();
                              handleDeleteMedicine(medicine.id, medicine.name);
                            }}
                            hitSlop={8}
                            accessibilityLabel={`Delete ${medicine.name}`}
                            accessibilityRole="button"
                            className="h-9 w-9 items-center justify-center rounded-full active:bg-neutral-100"
                          >
                            <Trash2 size={17} color="#a3a3a3" />
                          </Pressable>
                          <ChevronRight size={18} color="#a3a3a3" />
                        </Card>
                      </Pressable>
                      </FadeIn>
                    );
                  })}
                </View>
              </View>
            )}
          </>
        )}

        <View className="mt-6">
          <Button
            label="Add Medicine"
            icon={<PlusCircle size={18} color="white" />}
            onPress={() => router.push('/add-medicine')}
          />
        </View>

        <View className="mt-3 gap-3">
          <Pressable onPress={() => router.push('/(tabs)/upload')}>
            <Card className="flex-row items-center justify-between">
              <View className="flex-row items-center gap-3">
                <View className="h-9 w-9 items-center justify-center rounded-full bg-neutral-100">
                  <Upload size={18} color="#171717" />
                </View>
                <Text className="text-[15px] font-medium text-neutral-900">Scan a prescription</Text>
              </View>
              <ChevronRight size={20} color="#a3a3a3" />
            </Card>
          </Pressable>

          <Pressable onPress={() => router.push('/notifications')}>
            <Card className="flex-row items-center justify-between">
              <View className="flex-row items-center gap-3">
                <View className="h-9 w-9 items-center justify-center rounded-full bg-neutral-100">
                  <Clock3 size={18} color="#171717" />
                </View>
                <Text className="text-[15px] font-medium text-neutral-900">Reminders</Text>
              </View>
              <ChevronRight size={20} color="#a3a3a3" />
            </Card>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
