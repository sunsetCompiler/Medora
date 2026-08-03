import { useCallback, useState } from 'react';
import { View, Text, Pressable, ScrollView, KeyboardAvoidingView, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { UserSearch, Clock, CheckCircle2, XCircle } from 'lucide-react-native';

import { useAuthStore, useUserRole } from '@/lib/stores/auth-store';
import {
  requestPatientConnection,
  getMyOutgoingConnectionRequests,
  PatientNotFoundError,
  type CaregiverInvitation,
} from '@/lib/firebase/caregiverInvitations';
import { FAMILY_RELATIONSHIP_LABELS, type RelationshipType } from '@/lib/types/roles';
import { Card, TextField, Button, ErrorBanner, EmptyState } from '@/components/ui';

/**
 * Parts 8/9: a family member or professional caregiver who created
 * their own account directly (not via a patient's invitation link) can
 * ask to connect to a patient here. Entering an email with no matching
 * Medora account never sends anything and never grants anything — see
 * requestPatientConnection's PatientNotFoundError, thrown before any
 * Firestore write happens.
 */
export default function ConnectPatientScreen() {
  const user = useAuthStore((s) => s.user);
  const role = useUserRole();
  const isCaregiver = role === 'caregiver';

  const [email, setEmail] = useState('');
  const [relationshipLabel, setRelationshipLabel] = useState<string>(FAMILY_RELATIONSHIP_LABELS[0]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const [sentRequests, setSentRequests] = useState<CaregiverInvitation[]>([]);

  useFocusEffect(
    useCallback(() => {
      if (!user) return;
      getMyOutgoingConnectionRequests(user.uid).then(setSentRequests).catch(() => {});
    }, [user])
  );

  async function handleSubmit() {
    if (!user) return;
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setError('Please enter a valid email address.');
      return;
    }

    setSaving(true);
    setError('');
    setSuccess(false);
    try {
      const relationshipType: RelationshipType = isCaregiver ? 'caregiver' : 'family_member';
      await requestPatientConnection(
        { uid: user.uid, name: user.displayName || 'A Medora user', email: user.email || '' },
        relationshipType,
        isCaregiver ? 'Professional caregiver' : relationshipLabel,
        email
      );
      setSuccess(true);
      setEmail('');
      setSentRequests(await getMyOutgoingConnectionRequests(user.uid));
    } catch (err) {
      if (err instanceof PatientNotFoundError) {
        setError(err.message);
      } else {
        setError(err instanceof Error ? err.message : 'Could not send this request.');
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <SafeAreaView className="flex-1 bg-canvas" edges={['left', 'right', 'bottom']}>
      <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView className="flex-1 px-5 pt-4" contentContainerClassName="pb-10" keyboardShouldPersistTaps="handled">
        <Text className="text-[26px] font-bold tracking-tight text-neutral-900">Connect to a Patient</Text>
        <Text className="mt-2 text-[14px] leading-5 text-neutral-500">
          This is where you, as a family member or professional caregiver, request access to someone
          else&apos;s Medora account. Enter the patient&apos;s Medora account email — they&apos;ll need to
          approve your request before you can see anything of theirs; nothing is shared automatically.
          (Are you the patient, inviting someone to support you instead? Use &ldquo;Family &amp;
          Caregivers&rdquo; from Settings.)
        </Text>

        <Card className="mt-5 gap-4">
          <TextField
            label="Patient's email"
            value={email}
            onChangeText={setEmail}
            placeholder="their@email.com"
            autoCapitalize="none"
            keyboardType="email-address"
            returnKeyType="done"
            onSubmitEditing={handleSubmit}
          />

          {!isCaregiver && (
            <View>
              <Text className="mb-2 text-[13px] font-medium text-neutral-700">Your relationship to them</Text>
              <View className="flex-row flex-wrap gap-2">
                {FAMILY_RELATIONSHIP_LABELS.map((label) => (
                  <Pressable
                    key={label}
                    onPress={() => setRelationshipLabel(label)}
                    className={`rounded-full border px-3.5 py-2 ${
                      relationshipLabel === label ? 'border-ink bg-ink' : 'border-neutral-200 bg-white'
                    }`}
                  >
                    <Text className={`text-[13px] font-medium ${relationshipLabel === label ? 'text-white' : 'text-neutral-700'}`}>
                      {label}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
          )}

          {error ? <ErrorBanner message={error} /> : null}
          {success ? (
            <View className="rounded-2xl bg-green-50 px-4 py-3">
              <Text className="text-[13px] text-green-800">
                Request sent. You&apos;ll get access once they approve it.
              </Text>
            </View>
          ) : null}

          <Button label={saving ? 'Sending...' : 'Send Request'} loading={saving} onPress={handleSubmit} />
        </Card>

        <View className="mt-6">
          <Text className="mb-2 text-[11px] font-semibold uppercase tracking-[1.5px] text-neutral-500">
            YOUR REQUESTS
          </Text>
          {sentRequests.length === 0 ? (
            <EmptyState
              icon={UserSearch}
              title="No requests yet"
              message="Requests you send to patients will show up here with their status."
            />
          ) : (
            <View className="gap-2">
              {sentRequests.map((req) => (
                <Card key={req.id} padding="sm" className="flex-row items-center gap-3">
                  <StatusIcon status={req.status} />
                  <View className="flex-1">
                    <Text className="text-[14px] font-medium text-neutral-900">{req.patientName || req.patientEmail}</Text>
                    <Text className="text-[12.5px] text-neutral-500 capitalize">{req.status}</Text>
                  </View>
                </Card>
              ))}
            </View>
          )}
        </View>
      </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function StatusIcon({ status }: { status: CaregiverInvitation['status'] }) {
  if (status === 'accepted') {
    return (
      <View className="h-9 w-9 items-center justify-center rounded-full bg-green-50">
        <CheckCircle2 size={16} color="#16a34a" />
      </View>
    );
  }
  if (status === 'declined' || status === 'revoked') {
    return (
      <View className="h-9 w-9 items-center justify-center rounded-full bg-red-50">
        <XCircle size={16} color="#dc2626" />
      </View>
    );
  }
  return (
    <View className="h-9 w-9 items-center justify-center rounded-full bg-amber-50">
      <Clock size={16} color="#b45309" />
    </View>
  );
}
