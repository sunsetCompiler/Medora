import { useEffect, useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Mail, User as UserIcon, Pencil, Check, X, ShieldAlert, ShieldCheck } from 'lucide-react-native';

import { useAuthStore } from '@/lib/stores/auth-store';
import { updateDisplayName, resendVerificationEmail, refreshEmailVerificationStatus } from '@/lib/firebase/auth';
import { isValidProfileName } from '@/lib/validation';
import { Card, TextField, ErrorBanner, Button } from '@/components/ui';

export default function ProfileScreen() {
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);
  const initial = (user?.displayName ?? user?.email ?? '?').charAt(0).toUpperCase();

  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(user?.displayName ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [isVerified, setIsVerified] = useState(user?.emailVerified ?? false);
  const [checkingVerification, setCheckingVerification] = useState(false);
  const [resendSent, setResendSent] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);

  useEffect(() => {
    setIsVerified(user?.emailVerified ?? false);
  }, [user]);

  // A 30-second cooldown rather than a permanent one-time disable —
  // Firebase's own email delivery is sometimes slow, delayed, or lands
  // in spam, and someone who genuinely didn't receive it needs to be
  // able to try again without leaving and reopening this screen.
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => setResendCooldown((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  async function handleResendVerification() {
    setError('');
    try {
      await resendVerificationEmail();
      setResendSent(true);
      setResendCooldown(30);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send a verification email.');
    }
  }

  async function handleCheckVerification() {
    setCheckingVerification(true);
    try {
      const verified = await refreshEmailVerificationStatus();
      setIsVerified(verified);
    } finally {
      setCheckingVerification(false);
    }
  }

  function startEditing() {
    setName(user?.displayName ?? '');
    setError('');
    setEditing(true);
  }

  async function handleSave() {
    const trimmed = name.trim();
    if (!isValidProfileName(trimmed)) {
      setError('Please enter a valid name (letters, spaces, hyphens, apostrophes, and periods only).');
      return;
    }

    setSaving(true);
    setError('');
    try {
      const updatedUser = await updateDisplayName(trimmed);
      setUser(updatedUser);
      setEditing(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update your name. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <SafeAreaView className="flex-1 bg-canvas" edges={['left', 'right', 'bottom']}>
      <View className="flex-1 px-5 pt-6">
        <View className="items-center">
          <View className="h-24 w-24 items-center justify-center rounded-full bg-ink">
            <Text className="text-3xl font-semibold text-white">{initial}</Text>
          </View>

          {editing ? (
            <View className="mt-5 w-full gap-3">
              <TextField
                value={name}
                onChangeText={setName}
                placeholder="Your name"
                autoFocus
                returnKeyType="done"
                onSubmitEditing={handleSave}
              />
              {error ? <ErrorBanner message={error} /> : null}
              <View className="flex-row items-center gap-3">
                <Pressable
                  onPress={() => setEditing(false)}
                  disabled={saving}
                  accessibilityLabel="Cancel editing name"
                  accessibilityRole="button"
                  className="h-11 w-11 items-center justify-center rounded-full bg-neutral-100 active:bg-neutral-200"
                >
                  <X size={19} color="#171717" />
                </Pressable>
                <Pressable
                  onPress={handleSave}
                  disabled={saving}
                  className={`h-11 flex-1 flex-row items-center justify-center gap-2 rounded-full bg-ink ${
                    saving ? 'opacity-60' : ''
                  }`}
                >
                  <Check size={18} color="white" />
                  <Text className="text-[15px] font-semibold text-white">
                    {saving ? 'Saving...' : 'Save'}
                  </Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <Pressable
              onPress={startEditing}
              className="mt-4 flex-row items-center gap-2 active:opacity-70"
              hitSlop={8}
            >
              <Text className="text-2xl font-bold tracking-tight text-neutral-900">
                {user?.displayName || 'Medora user'}
              </Text>
              <Pencil size={16} color="#a3a3a3" />
            </Pressable>
          )}
        </View>

        <View className="mt-8 gap-3">
          <Card className="flex-row items-center gap-3">
            <UserIcon size={18} color="#a3a3a3" />
            <Text className="text-[15px] text-neutral-700">{user?.displayName || '—'}</Text>
          </Card>
          <Card className="flex-row items-center gap-3">
            <Mail size={18} color="#a3a3a3" />
            <Text className="text-[15px] text-neutral-700">{user?.email || '—'}</Text>
          </Card>

          <Card className="gap-2">
            <View className="flex-row items-center gap-3">
              {isVerified ? (
                <ShieldCheck size={18} color="#16a34a" />
              ) : (
                <ShieldAlert size={18} color="#b45309" />
              )}
              <Text className={`flex-1 text-[15px] ${isVerified ? 'text-green-700' : 'text-amber-700'}`}>
                {isVerified ? 'Email verified' : 'Email not verified yet'}
              </Text>
            </View>
            {!isVerified && (
              <View className="mt-1 flex-row items-center gap-2">
                <View className="flex-1">
                  <Button
                    label={resendCooldown > 0 ? `Resend in ${resendCooldown}s` : 'Resend email'}
                    variant="secondary"
                    size="md"
                    disabled={resendCooldown > 0}
                    onPress={handleResendVerification}
                  />
                </View>
                <View className="flex-1">
                  <Button
                    label="I've verified"
                    size="md"
                    loading={checkingVerification}
                    onPress={handleCheckVerification}
                  />
                </View>
              </View>
            )}
            {!isVerified && resendSent ? (
              <Text className="mt-1 text-[12.5px] text-neutral-500">
                Sent to {user?.email}. If it doesn&apos;t arrive in a few minutes, check your spam
                folder before requesting another.
              </Text>
            ) : null}
            {error ? <ErrorBanner message={error} /> : null}
          </Card>
        </View>
      </View>
    </SafeAreaView>
  );
}
