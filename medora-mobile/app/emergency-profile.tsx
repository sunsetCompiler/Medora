import { useEffect, useState } from 'react';
import { View, Text, ScrollView, KeyboardAvoidingView, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { HeartPulse } from 'lucide-react-native';

import { useAuthStore } from '@/lib/stores/auth-store';
import { getEmergencyProfile, updateEmergencyProfile, type EmergencyProfile } from '@/lib/firebase/firestore';
import { normalizePhoneDigits, isValidIndianMobile } from '@/lib/validation';
import { Card, TextField, Button, ErrorBanner } from '@/components/ui';

const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

export default function EmergencyProfileScreen() {
  const user = useAuthStore((s) => s.user);
  const [profile, setProfile] = useState<EmergencyProfile>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!user) return;
    getEmergencyProfile(user.uid)
      .then((p) => setProfile(p ?? {}))
      .finally(() => setLoading(false));
  }, [user]);

  function set<K extends keyof EmergencyProfile>(key: K, value: EmergencyProfile[K]) {
    setProfile((p) => ({ ...p, [key]: value }));
    setSaved(false);
  }

  async function handleSave() {
    if (!user) return;

    // Both phone fields are optional (blank = "no contact recorded"),
    // but any value entered must be a valid 10-digit Indian mobile
    // number — never save something that can't actually be dialed.
    for (const [label, value] of [
      ['Emergency contact phone', profile.emergencyContactPhone],
      ['Primary doctor phone', profile.primaryDoctorPhone],
    ] as const) {
      if (value && !isValidIndianMobile(value)) {
        setError(`${label} must be exactly 10 digits (e.g. 98765 43210).`);
        return;
      }
    }

    setSaving(true);
    setError('');
    try {
      await updateEmergencyProfile(user.uid, profile);
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save your emergency profile.');
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <SafeAreaView className="flex-1 bg-canvas" edges={['left', 'right', 'bottom']} />;
  }

  return (
    <SafeAreaView className="flex-1 bg-canvas" edges={['left', 'right', 'bottom']}>
      <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView className="flex-1 px-5 pt-4" contentContainerClassName="pb-10" keyboardShouldPersistTaps="handled">
        <View className="flex-row items-center gap-3">
          <View className="h-11 w-11 items-center justify-center rounded-full bg-red-50">
            <HeartPulse size={20} color="#dc2626" />
          </View>
          <View className="flex-1">
            <Text className="text-[24px] font-bold tracking-tight text-neutral-900">Emergency Profile</Text>
            <Text className="text-[13px] text-neutral-500">For first responders or a caregiver in an emergency</Text>
          </View>
        </View>

        <Card className="mt-6 gap-4">
          <View>
            <Text className="mb-1.5 text-[13px] font-medium text-neutral-700">Blood group</Text>
            <View className="flex-row flex-wrap gap-2">
              {BLOOD_GROUPS.map((group) => (
                <Button
                  key={group}
                  label={group}
                  size="md"
                  fullWidth={false}
                  variant={profile.bloodGroup === group ? 'primary' : 'secondary'}
                  onPress={() => set('bloodGroup', group)}
                />
              ))}
            </View>
          </View>

          <TextField label="Allergies" value={profile.allergies ?? ''} onChangeText={(v) => set('allergies', v)} placeholder="e.g. Penicillin, peanuts" returnKeyType="next" />
          <TextField label="Medical conditions" value={profile.conditions ?? ''} onChangeText={(v) => set('conditions', v)} placeholder="e.g. Diabetes, hypertension" returnKeyType="done" />
        </Card>

        <Card className="mt-4 gap-4">
          <Text className="text-[15px] font-semibold text-neutral-900">Emergency contact</Text>
          <TextField label="Name" value={profile.emergencyContactName ?? ''} onChangeText={(v) => set('emergencyContactName', v)} placeholder="e.g. Priya Sharma" returnKeyType="next" />
          <TextField label="Phone" value={profile.emergencyContactPhone ?? ''} onChangeText={(v) => set('emergencyContactPhone', normalizePhoneDigits(v))} placeholder="e.g. 98765 43210" keyboardType="phone-pad" returnKeyType="done" />
        </Card>

        <Card className="mt-4 gap-4">
          <Text className="text-[15px] font-semibold text-neutral-900">Primary doctor</Text>
          <TextField label="Name" value={profile.primaryDoctorName ?? ''} onChangeText={(v) => set('primaryDoctorName', v)} placeholder="e.g. Dr. Mehta" returnKeyType="next" />
          <TextField label="Phone" value={profile.primaryDoctorPhone ?? ''} onChangeText={(v) => set('primaryDoctorPhone', normalizePhoneDigits(v))} placeholder="e.g. 98765 43210" keyboardType="phone-pad" returnKeyType="done" />
        </Card>

        <Card className="mt-4 gap-4">
          <Text className="text-[15px] font-semibold text-neutral-900">Insurance</Text>
          <TextField label="Provider" value={profile.insuranceProvider ?? ''} onChangeText={(v) => set('insuranceProvider', v)} placeholder="e.g. Star Health" returnKeyType="next" />
          <TextField label="Policy number" value={profile.insurancePolicyNumber ?? ''} onChangeText={(v) => set('insurancePolicyNumber', v)} placeholder="e.g. SH-123456789" returnKeyType="done" />
        </Card>

        {error ? (
          <View className="mt-4">
            <ErrorBanner message={error} />
          </View>
        ) : null}

        <View className="mt-6">
          <Button label={saving ? 'Saving...' : saved ? 'Saved' : 'Save'} loading={saving} onPress={handleSave} />
        </View>
      </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
