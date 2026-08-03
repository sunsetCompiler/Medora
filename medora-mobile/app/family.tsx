import { useCallback, useState } from 'react';
import { View, Text, Pressable, ScrollView, Alert, KeyboardAvoidingView, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { router } from 'expo-router';
import { UserPlus, Trash2, Users, Mail, Clock, Check, LayoutDashboard, X } from 'lucide-react-native';

import { useAuthStore } from '@/lib/stores/auth-store';
import { useCaregiverStore } from '@/lib/stores/caregiver-store';
import {
  sendCaregiverInvitation,
  getInvitationsSentByMe,
  getIncomingConnectionRequests,
  approveConnectionRequest,
  declineCaregiverInvitation,
  cancelInvitation,
  type CaregiverInvitation,
} from '@/lib/firebase/caregiverInvitations';
import {
  DEFAULT_CAREGIVER_PERMISSIONS,
  DEFAULT_PROFESSIONAL_CAREGIVER_PERMISSIONS,
  resolveRelationshipType,
  type CaregiverPermissions,
} from '@/lib/firebase/firestore';
import { FAMILY_RELATIONSHIP_LABELS, type RelationshipType } from '@/lib/types/roles';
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
  relationshipType: RelationshipType;
  relationshipLabel: string;
  email: string;
  permissions: CaregiverPermissions;
}

function blankForm(): FormState {
  return {
    name: '',
    relationshipType: 'family_member',
    relationshipLabel: FAMILY_RELATIONSHIP_LABELS[0],
    email: '',
    permissions: { ...DEFAULT_CAREGIVER_PERMISSIONS },
  };
}

export default function FamilyScreen() {
  const user = useAuthStore((s) => s.user);
  const { caregivers, load, remove } = useCaregiverStore();

  const [sentInvitations, setSentInvitations] = useState<CaregiverInvitation[]>([]);
  const [incomingRequests, setIncomingRequests] = useState<CaregiverInvitation[]>([]);
  const [respondingId, setRespondingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<FormState>(blankForm());
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useFocusEffect(
    useCallback(() => {
      if (!user) return;
      load(user.uid);
      getInvitationsSentByMe(user.uid).then(setSentInvitations).catch(() => {});
      getIncomingConnectionRequests(user.uid).then(setIncomingRequests).catch(() => {});
    }, [user, load])
  );

  function openAddForm() {
    setForm(blankForm());
    setError('');
    setShowForm(true);
  }

  function setRelationshipType(relationshipType: RelationshipType) {
    setForm((f) => ({
      ...f,
      relationshipType,
      permissions: relationshipType === 'caregiver' ? DEFAULT_PROFESSIONAL_CAREGIVER_PERMISSIONS : DEFAULT_CAREGIVER_PERMISSIONS,
    }));
  }

  function togglePermission(key: keyof CaregiverPermissions) {
    setForm((f) => ({ ...f, permissions: { ...f.permissions, [key]: !f.permissions[key] } }));
  }

  async function handleSend() {
    if (!user) return;
    if (!form.name.trim()) {
      setError("Please enter the person's name.");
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
        form.relationshipType,
        form.relationshipType === 'caregiver' ? 'Professional caregiver' : form.relationshipLabel,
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

  async function handleApprove(request: CaregiverInvitation) {
    if (!user) return;
    setRespondingId(request.id);
    try {
      await approveConnectionRequest(request.id, user.uid);
      setIncomingRequests((prev) => prev.filter((r) => r.id !== request.id));
      await load(user.uid);
    } catch (err) {
      Alert.alert('Could not approve', err instanceof Error ? err.message : 'Please try again.');
    } finally {
      setRespondingId(null);
    }
  }

  async function handleDeclineRequest(request: CaregiverInvitation) {
    setRespondingId(request.id);
    try {
      await declineCaregiverInvitation(request.id);
      setIncomingRequests((prev) => prev.filter((r) => r.id !== request.id));
    } catch (err) {
      Alert.alert('Could not decline', err instanceof Error ? err.message : 'Please try again.');
    } finally {
      setRespondingId(null);
    }
  }

  async function handleCancelInvitation(invitationId: string) {
    setRespondingId(invitationId);
    try {
      await cancelInvitation(invitationId);
      setSentInvitations((prev) => prev.filter((i) => i.id !== invitationId));
    } catch {
      // Non-fatal — the invitation stays visible if the cancel failed; the person can try again.
    } finally {
      setRespondingId(null);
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
      <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView className="flex-1 px-5 pt-4" contentContainerClassName="pb-10" keyboardShouldPersistTaps="handled">
        <Text className="text-[26px] font-bold tracking-tight text-neutral-900">Family & Caregivers</Text>
        <Text className="mt-2 text-[14px] leading-5 text-neutral-500">
          This is where you, as the person being cared for, invite a trusted family member or
          professional caregiver to see your information. Choose exactly what they can see — access
          only becomes active once it&apos;s accepted. (Looking to request access to someone
          else&apos;s account instead? Use &ldquo;Connect to a Patient&rdquo; from Settings.)
        </Text>

        <View className="mt-5 flex-row items-center gap-3">
          <View className="flex-1">
            <Button label="Invite Someone" icon={<UserPlus size={17} color="white" />} onPress={openAddForm} />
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
            <Text className="text-[16px] font-semibold text-neutral-900">Invite Someone</Text>

            <View>
              <Text className="mb-2 text-[13px] font-medium text-neutral-700">Relationship</Text>
              <View className="flex-row gap-2">
                {(['family_member', 'caregiver'] as RelationshipType[]).map((type) => (
                  <Pressable
                    key={type}
                    onPress={() => setRelationshipType(type)}
                    className={`flex-1 items-center rounded-2xl border px-3 py-3 ${
                      form.relationshipType === type ? 'border-ink bg-ink' : 'border-neutral-200 bg-white'
                    }`}
                  >
                    <Text className={`text-[13.5px] font-semibold ${form.relationshipType === type ? 'text-white' : 'text-neutral-700'}`}>
                      {type === 'family_member' ? 'Family Member' : 'Professional Caregiver'}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>

            <TextField label="Name" value={form.name} onChangeText={(v) => setForm((f) => ({ ...f, name: v }))} placeholder="e.g. Priya Sharma" autoFocus returnKeyType="next" />

            {form.relationshipType === 'family_member' && (
              <View>
                <Text className="mb-2 text-[13px] font-medium text-neutral-700">Their relationship to you</Text>
                <View className="flex-row flex-wrap gap-2">
                  {FAMILY_RELATIONSHIP_LABELS.map((label) => (
                    <Pressable
                      key={label}
                      onPress={() => setForm((f) => ({ ...f, relationshipLabel: label }))}
                      className={`rounded-full border px-3.5 py-2 ${
                        form.relationshipLabel === label ? 'border-ink bg-ink' : 'border-neutral-200 bg-white'
                      }`}
                    >
                      <Text className={`text-[13px] font-medium ${form.relationshipLabel === label ? 'text-white' : 'text-neutral-700'}`}>
                        {label}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            )}

            <TextField
              label="Email"
              value={form.email}
              onChangeText={(v) => setForm((f) => ({ ...f, email: v }))}
              placeholder="Their Medora account email"
              autoCapitalize="none"
              keyboardType="email-address"
              returnKeyType="done"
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

        {incomingRequests.length > 0 && (
          <View className="mt-6">
            <Text className="mb-2 text-[11px] font-semibold uppercase tracking-[1.5px] text-neutral-500">
              REQUESTS TO REVIEW
            </Text>
            <View className="gap-2">
              {incomingRequests.map((req) => (
                <Card key={req.id} className="gap-3">
                  <View className="flex-row items-center gap-3">
                    <View className="h-9 w-9 items-center justify-center rounded-full bg-blue-50">
                      <Users size={16} color="#2563eb" />
                    </View>
                    <View className="flex-1">
                      <Text className="text-[14px] font-medium text-neutral-900">{req.linkedName}</Text>
                      <Text className="text-[12.5px] text-neutral-500">
                        {req.linkedEmail} · says they are your{' '}
                        {req.relationshipType === 'caregiver' ? 'professional caregiver' : (req.relationshipLabel || 'family member').toLowerCase()}
                      </Text>
                    </View>
                  </View>
                  <View className="flex-row items-center gap-3">
                    <View className="flex-1">
                      <Button
                        label="Decline"
                        variant="secondary"
                        disabled={respondingId === req.id}
                        onPress={() => handleDeclineRequest(req)}
                      />
                    </View>
                    <View className="flex-1">
                      <Button label="Approve" loading={respondingId === req.id} onPress={() => handleApprove(req)} />
                    </View>
                  </View>
                </Card>
              ))}
            </View>
          </View>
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
                    <Text className="text-[14px] font-medium text-neutral-900">{inv.linkedName}</Text>
                    <Text className="text-[12.5px] text-neutral-500">{inv.linkedEmail} · waiting for response</Text>
                    {inv.emailStatus === 'failed' && (
                      <Text className="mt-0.5 text-[11.5px] font-medium text-red-600">
                        We couldn&apos;t deliver the invitation email — ask them to check their email is correct.
                      </Text>
                    )}
                    {inv.emailStatus === 'sent_test_sender' && (
                      <Text className="mt-0.5 text-[11.5px] font-medium text-amber-600">
                        Sent from a shared test address — it may not reach every inbox reliably. If
                        they don&apos;t see it, share the invite link with them directly.
                      </Text>
                    )}
                  </View>
                  <Pressable
                    onPress={() => handleCancelInvitation(inv.id)}
                    disabled={respondingId === inv.id}
                    hitSlop={8}
                    accessibilityLabel={`Cancel invitation to ${inv.linkedName}`}
                    accessibilityRole="button"
                    className="h-8 w-8 items-center justify-center rounded-full active:bg-neutral-100"
                  >
                    <X size={15} color="#a3a3a3" />
                  </Pressable>
                </Card>
              ))}
            </View>
          </View>
        )}

        <View className="mt-6">
          <Text className="mb-2 text-[11px] font-semibold uppercase tracking-[1.5px] text-neutral-500">
            ACTIVE ACCESS
          </Text>
          {caregivers.length === 0 ? (
            <EmptyState
              icon={Users}
              title="No one has access yet"
              message="Once someone accepts your invitation or you approve their request, they'll appear here with the access you granted."
            />
          ) : (
            <View className="gap-3">
              {caregivers.map((caregiver) => {
                const grantedCount = Object.values(caregiver.permissions).filter(Boolean).length;
                const relationshipType = resolveRelationshipType(caregiver);
                return (
                  <Card key={caregiver.id} className="flex-row items-start gap-3">
                    <View className="h-11 w-11 items-center justify-center rounded-full bg-green-50">
                      <Check size={18} color="#16a34a" />
                    </View>
                    <View className="flex-1">
                      <Text className="text-[16px] font-semibold text-neutral-900">{caregiver.name}</Text>
                      <Text className="text-[13px] text-neutral-500">
                        {relationshipType === 'caregiver' ? 'Professional caregiver' : caregiver.relationship || 'Family member'}
                      </Text>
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
                      accessibilityLabel={`Revoke access for ${caregiver.name}`}
                      accessibilityRole="button"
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
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
