import { useCallback, useState } from 'react';
import { View, Text, Pressable, ScrollView, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { router } from 'expo-router';
import { UserPlus, Trash2, Users, Mail, Clock, Check, LayoutDashboard } from 'lucide-react-native';

import { useAuthStore } from '@/lib/stores/auth-store';
import { useCaregiverStore } from '@/lib/stores/caregiver-store';
import { sendCaregiverInvitation, getInvitationsSentByMe, type CaregiverInvitation } from '@/lib/firebase/caregiverInvitations';
import { DEFAULT_CAREGIVER_PERMISSIONS, type CaregiverPermissions } from '@/lib/firebase/firestore';
import { Card, TextField, Button, ErrorBanner, EmptyState } from '@/components/ui';

const PERMISSION_LABELS: { key: keyof CaregiverPermissions; label: string }[] = [
  { key: 'viewMedicines', label: 'View medicines' },
  { key: 'viewAppointments', label: 'View appointments' },
  { key: 'viewAdherence', label: 'View adherence' },
  { key: 'viewRefillReminders', label: 'View refill reminders' },
  { key: 'receiveMissedDoseAlerts', label: 'Receive missed-dose alerts' },
  { key: 'receiveAppointmentReminders', label: 'Receive appointment reminders' },
  { key: 'receiveWellnessUpdates', label: 'Receive wellness updates' },
];

interface FormState {
  name: string;
  relationship: string;
  email: string;
  permissions: CaregiverPermissions;
}

function blankForm(): FormState {
  return { name: '', relationship: '', email: '', permissions: { ...DEFAULT_CAREGIVER_PERMISSIONS } };
}

export default function FamilyScreen() {
  const user = useAuthStore((s) => s.user);
  const { caregivers, load, remove } = useCaregiverStore();

  const [sentInvitations, setSentInvitations] = useState<CaregiverInvitation[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<FormState>(blankForm());
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useFocusEffect(
    useCallback(() => {
      if (!user) return;
      load(user.uid);
      getInvitationsSentByMe(user.uid).then(setSentInvitations).catch(() => {});
    }, [user, load])
  );

  function openAddForm() {
    setForm(blankForm());
    setError('');
    setShowForm(true);
  }

  function togglePermission(key: keyof CaregiverPermissions) {
    setForm((f) => ({ ...f, permissions: { ...f.permissions, [key]: !f.permissions[key] } }));
  }

  async function handleSend() {
    if (!user) return;
    if (!form.name.trim()) {
      setError("Please enter the family member's name.");
      return;
    }
    if (!form.relationship.trim()) {
      setError('Please enter their relationship to you.');
      return;
    }
    if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) {
      setError('Please enter a valid email address.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      await sendCaregiverInvitation(
        { uid: user.uid, name: user.displayName || 'A Medora user', email: user.email || '' },
        form.email,
        form.name,
        form.relationship,
        form.permissions
      );
      setSentInvitations(await getInvitationsSentByMe(user.uid));
      setShowForm(false);
      setForm(blankForm());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send this invitation.');
    } finally {
      setSaving(false);
    }
  }

  function handleRevoke(caregiverId: string, name: string) {
    if (!user) return;
    Alert.alert('Remove Access', `Remove ${name} and revoke their access immediately?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => remove(user.uid, caregiverId) },
    ]);
  }

  const pendingInvitations = sentInvitations.filter((i) => i.status === 'pending');

  return (
    <SafeAreaView className="flex-1 bg-canvas" edges={['left', 'right', 'bottom']}>
      <ScrollView className="flex-1 px-5 pt-4" contentContainerClassName="pb-10" keyboardShouldPersistTaps="handled">
        <Text className="text-[26px] font-bold tracking-tight text-neutral-900">Family & Caregivers</Text>
        <Text className="mt-2 text-[14px] leading-5 text-neutral-500">
          Invite a trusted family member and choose exactly what they can see. Access only becomes
          active once they accept.
        </Text>

        <View className="mt-5 flex-row items-center gap-3">
          <View className="flex-1">
            <Button label="Invite Family Member" icon={<UserPlus size={17} color="white" />} onPress={openAddForm} />
          </View>
          <Pressable
            onPress={() => router.push('/caregiver-dashboard')}
            className="h-12 w-12 items-center justify-center rounded-full border border-neutral-300 bg-white"
          >
            <LayoutDashboard size={19} color="#171717" />
          </Pressable>
        </View>

        {showForm && (
          <Card className="mt-5 gap-4">
            <Text className="text-[16px] font-semibold text-neutral-900">Invite Family Member</Text>

            <TextField label="Name" value={form.name} onChangeText={(v) => setForm((f) => ({ ...f, name: v }))} placeholder="e.g. Priya Sharma" autoFocus />
            <TextField label="Relationship" value={form.relationship} onChangeText={(v) => setForm((f) => ({ ...f, relationship: v }))} placeholder="e.g. Daughter" />
            <TextField
              label="Email"
              value={form.email}
              onChangeText={(v) => setForm((f) => ({ ...f, email: v }))}
              placeholder="Their Medora account email"
              autoCapitalize="none"
              keyboardType="email-address"
            />

            <View>
              <Text className="mb-2 text-[13px] font-medium text-neutral-700">Permissions</Text>
              <View className="gap-1">
                {PERMISSION_LABELS.map(({ key, label }) => (
                  <Pressable key={key} onPress={() => togglePermission(key)} className="flex-row items-center justify-between py-2">
                    <Text className="text-[14px] text-neutral-700">{label}</Text>
                    <View className={`h-6 w-11 rounded-full px-0.5 ${form.permissions[key] ? 'bg-ink' : 'bg-neutral-200'}`}>
                      <View className={`h-5 w-5 rounded-full bg-white ${form.permissions[key] ? 'ml-auto' : ''}`} style={{ marginTop: 2 }} />
                    </View>
                  </Pressable>
                ))}
              </View>
            </View>

            {error ? <ErrorBanner message={error} /> : null}

            <View className="flex-row items-center gap-3">
              <View className="flex-1">
                <Button label="Cancel" variant="secondary" onPress={() => setShowForm(false)} />
              </View>
              <View className="flex-1">
                <Button label={saving ? 'Sending...' : 'Send Invitation'} loading={saving} onPress={handleSend} />
              </View>
            </View>
          </Card>
        )}

        {pendingInvitations.length > 0 && (
          <View className="mt-6">
            <Text className="mb-2 text-[11px] font-semibold uppercase tracking-[1.5px] text-neutral-500">
              PENDING INVITATIONS
            </Text>
            <View className="gap-2">
              {pendingInvitations.map((inv) => (
                <Card key={inv.id} padding="sm" className="flex-row items-center gap-3">
                  <View className="h-9 w-9 items-center justify-center rounded-full bg-amber-50">
                    <Clock size={16} color="#b45309" />
                  </View>
                  <View className="flex-1">
                    <Text className="text-[14px] font-medium text-neutral-900">{inv.caregiverName}</Text>
                    <Text className="text-[12.5px] text-neutral-500">{inv.caregiverEmail} · waiting for response</Text>
                  </View>
                </Card>
              ))}
            </View>
          </View>
        )}

        <View className="mt-6">
          <Text className="mb-2 text-[11px] font-semibold uppercase tracking-[1.5px] text-neutral-500">
            ACTIVE CAREGIVERS
          </Text>
          {caregivers.length === 0 ? (
            <EmptyState
              icon={Users}
              title="No caregivers yet"
              message="Once someone accepts your invitation, they'll appear here with the access you granted."
            />
          ) : (
            <View className="gap-3">
              {caregivers.map((caregiver) => {
                const grantedCount = Object.values(caregiver.permissions).filter(Boolean).length;
                return (
                  <Card key={caregiver.id} className="flex-row items-start gap-3">
                    <View className="h-11 w-11 items-center justify-center rounded-full bg-green-50">
                      <Check size={18} color="#16a34a" />
                    </View>
                    <View className="flex-1">
                      <Text className="text-[16px] font-semibold text-neutral-900">{caregiver.name}</Text>
                      <Text className="text-[13px] text-neutral-500">{caregiver.relationship}</Text>
                      {caregiver.email ? (
                        <View className="mt-1 flex-row items-center gap-1">
                          <Mail size={11} color="#a3a3a3" />
                          <Text className="text-[12.5px] text-neutral-500">{caregiver.email}</Text>
                        </View>
                      ) : null}
                      <Text className="mt-1.5 text-[12px] text-neutral-400">
                        {grantedCount} of {PERMISSION_LABELS.length} permissions granted
                      </Text>
                    </View>
                    <Pressable
                      onPress={() => handleRevoke(caregiver.id, caregiver.name)}
                      hitSlop={8}
                      className="h-8 w-8 items-center justify-center rounded-full active:bg-neutral-100"
                    >
                      <Trash2 size={15} color="#a3a3a3" />
                    </Pressable>
                  </Card>
                );
              })}
            </View>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
