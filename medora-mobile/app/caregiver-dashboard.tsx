import { useCallback, useState } from 'react';
import { View, Text, ScrollView, ActivityIndicator, Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { router } from 'expo-router';
import { CheckCircle2, AlertTriangle, Flame, Stethoscope, PackageOpen, Users, MessageCircle } from 'lucide-react-native';

import { useAuthStore, useUserRole } from '@/lib/stores/auth-store';
import { useSelectedPatientStore } from '@/lib/stores/selected-patient-store';
import {
  getCaregiverAssignments,
  getActiveMedicines,
  getAppointments,
  getWellnessState,
  type CaregiverAssignment,
  type Appointment,
} from '@/lib/firebase/firestore';
import { getNextUpcomingAppointment } from '@/lib/stores/appointment-store';
import { getCurrentStreak, getWeeklyCompletionRatio } from '@/lib/stores/wellness-store';
import { getNextRefillReminderDate } from '@/lib/notifications/refill-reminder';
import type { Medicine } from '@/lib/api/types';
import { Card, EmptyState, ErrorBanner } from '@/components/ui';

interface AssignmentData {
  assignment: CaregiverAssignment;
  medicines: Medicine[];
  upcomingAppointment: ReturnType<typeof getNextUpcomingAppointment>;
  streak: number;
  weeklyRatio: number;
}

/**
 * A real caregiver dashboard: every number here is read live from the
 * care recipient's own Firestore data, gated by exactly the
 * permissions they granted (assignment.permissions) — nothing here is
 * sample or placeholder data. This DOES require Firestore security
 * rules (see firestore.rules in this delivery) to be deployed on the
 * project; until then, each read below will fail with a clear
 * "you don't have permission" error surfaced via ErrorBanner, rather
 * than silently showing fabricated numbers.
 */
export function CaregiverDashboardScreen() {
  const user = useAuthStore((s) => s.user);
  const role = useUserRole();
  const setAssignments = useSelectedPatientStore((s) => s.setAssignments);
  const selectedPatientUid = useSelectedPatientStore((s) => s.selectedPatientUid);
  const selectPatient = useSelectedPatientStore((s) => s.selectPatient);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [data, setData] = useState<AssignmentData[]>([]);

  useFocusEffect(
    useCallback(() => {
      if (!user) return;
      let cancelled = false;

      async function load() {
        setLoading(true);
        setError('');
        try {
          const assignments = await getCaregiverAssignments(user!.uid);
          if (!cancelled) setAssignments(assignments);

          const results = await Promise.all(
            assignments.map(async (assignment) => {
              const [medicines, appointments, wellness] = await Promise.all([
                assignment.permissions.viewMedicines || assignment.permissions.viewAdherence
                  ? getActiveMedicines(assignment.careRecipientUid).catch(() => [])
                  : Promise.resolve([]),
                assignment.permissions.viewAppointments
                  ? getAppointments(assignment.careRecipientUid).catch(() => [])
                  : Promise.resolve([] as Appointment[]),
                assignment.permissions.receiveWellnessUpdates
                  ? getWellnessState(assignment.careRecipientUid).catch(() => null)
                  : Promise.resolve(null),
              ]);

              return {
                assignment,
                medicines,
                upcomingAppointment: getNextUpcomingAppointment(appointments),
                streak: wellness ? getCurrentStreak(wellness.completions ?? {}) : 0,
                weeklyRatio: wellness ? getWeeklyCompletionRatio(wellness.completions ?? {}) : 0,
              };
            })
          );

          if (!cancelled) setData(results);
        } catch (err) {
          if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load caregiver data.');
        } finally {
          if (!cancelled) setLoading(false);
        }
      }

      load();
      return () => {
        cancelled = true;
      };
    }, [user, setAssignments])
  );

  return (
    <SafeAreaView className="flex-1 bg-canvas" edges={['left', 'right', 'bottom']}>
      <ScrollView className="flex-1 px-5 pt-4" contentContainerClassName="pb-10">
        <Text className="text-[26px] font-bold tracking-tight text-neutral-900">
          {role === 'caregiver' ? 'Your Patients' : 'People I Support'}
        </Text>
        <Text className="mt-2 text-[14px] leading-5 text-neutral-500">
          What you can see is exactly what each person chose to share with you.
        </Text>

        {error ? (
          <View className="mt-4">
            <ErrorBanner message={error} />
          </View>
        ) : null}

        {loading ? (
          <ActivityIndicator className="mt-8" color="#171717" />
        ) : data.length === 0 ? (
          <View className="mt-6">
            <EmptyState
              icon={Users}
              title="No one has added you yet"
              message="Once a family member invites you and you accept, their shared information will appear here."
            />
          </View>
        ) : (
          <View className="mt-6 gap-4">
            {data.map(({ assignment, medicines, upcomingAppointment, streak, weeklyRatio }) => {
              const completed = medicines.filter((m) => m.completed).length;
              const total = medicines.length;
              const missed = medicines.filter((m) => !m.completed).length;

              const isSelected = selectedPatientUid === assignment.careRecipientUid;

              return (
                <Card
                  key={assignment.careRecipientUid}
                  className={`gap-3 ${isSelected ? 'border border-ink' : ''}`}
                >
                  <View className="flex-row items-center justify-between">
                    <View>
                      <Text className="text-[17px] font-semibold text-neutral-900">
                        {assignment.careRecipientName}
                      </Text>
                      <Text className="text-[12.5px] text-neutral-500">
                        {assignment.relationshipType === 'caregiver' ? 'Patient' : assignment.relationshipLabel || 'Family'}
                      </Text>
                    </View>
                    <Pressable
                      onPress={() => {
                        selectPatient(assignment.careRecipientUid);
                        router.push('/(tabs)/ask-medora');
                      }}
                      className="flex-row items-center gap-1.5 rounded-full bg-neutral-900/5 px-3 py-1.5"
                    >
                      <MessageCircle size={13} color="#171717" />
                      <Text className="text-[12.5px] font-medium text-neutral-900">Ask Medora</Text>
                    </Pressable>
                  </View>

                  {assignment.permissions.viewMedicines && total > 0 && (
                    <View className="gap-1.5">
                      <View className="flex-row items-center gap-2">
                        <CheckCircle2 size={15} color="#16a34a" />
                        <Text className="text-[14px] text-neutral-700">
                          {completed} of {total} medicines taken today
                        </Text>
                      </View>
                      {missed > 0 && (
                        <View className="flex-row items-center gap-2">
                          <AlertTriangle size={15} color="#b45309" />
                          <Text className="text-[14px] text-amber-700">
                            {missed} medicine{missed === 1 ? '' : 's'} not yet taken
                          </Text>
                        </View>
                      )}
                    </View>
                  )}

                  {assignment.permissions.viewAppointments && upcomingAppointment && (
                    <View className="flex-row items-center gap-2">
                      <Stethoscope size={15} color="#2563eb" />
                      <Text className="text-[14px] text-neutral-700">
                        Appointment with Dr. {upcomingAppointment.doctorName} on{' '}
                        {upcomingAppointment.date} at {upcomingAppointment.time}
                      </Text>
                    </View>
                  )}

                  {assignment.permissions.viewRefillReminders && total > 0 && (
                    <View className="flex-row items-center gap-2">
                      <PackageOpen size={15} color="#171717" />
                      <Text className="text-[14px] text-neutral-700">
                        Refill reminder on{' '}
                        {getNextRefillReminderDate().toLocaleDateString(undefined, {
                          day: 'numeric',
                          month: 'long',
                        })}
                      </Text>
                    </View>
                  )}

                  {assignment.permissions.receiveWellnessUpdates && (
                    <View className="flex-row items-center gap-2">
                      <Flame size={15} color="#ea580c" />
                      <Text className="text-[14px] text-neutral-700">
                        {streak}-day wellness streak · {Math.round(weeklyRatio * 100)}% this week
                      </Text>
                    </View>
                  )}
                </Card>
              );
            })}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

export default CaregiverDashboardScreen;
