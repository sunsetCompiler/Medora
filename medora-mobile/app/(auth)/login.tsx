import { useState } from 'react';
import { View, Text, Pressable, KeyboardAvoidingView, Platform, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Link, router } from 'expo-router';
import { ShieldCheck } from 'lucide-react-native';

import { signInWithEmail, resetPassword } from '@/lib/firebase/auth';
import { useGoogleAuth } from '@/lib/hooks/use-google-auth';
import { Button, TextField, ErrorBanner } from '@/components/ui';

export default function LoginScreen() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [resetSent, setResetSent] = useState(false);
  const [resetting, setResetting] = useState(false);

  const { isReady, promptGoogleSignIn } = useGoogleAuth(
    () => router.replace('/(tabs)'),
    (message) => setError(message)
  );

  async function handleLogin() {
    if (!email.trim() || !password) {
      setError('Enter your email and password.');
      return;
    }

    setError('');
    setLoading(true);
    try {
      await signInWithEmail(email.trim(), password);
      router.replace('/(tabs)');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not sign in. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  async function handleForgotPassword() {
    if (!email.trim()) {
      setError('Enter your email above first, then tap "Forgot password?" again.');
      return;
    }
    setError('');
    setResetting(true);
    try {
      await resetPassword(email.trim());
      setResetSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send a reset email. Please try again.');
    } finally {
      setResetting(false);
    }
  }

  return (
    <SafeAreaView className="flex-1 bg-canvas">
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        className="flex-1"
      >
        <ScrollView
          contentContainerClassName="flex-grow justify-center px-6"
          keyboardShouldPersistTaps="handled"
        >
          <View className="mb-8 h-14 w-14 items-center justify-center rounded-2xl bg-ink">
            <ShieldCheck size={26} color="#ffffff" />
          </View>

          <Text className="text-[11px] font-semibold uppercase tracking-[2.5px] text-neutral-500">
            WELCOME BACK
          </Text>
          <Text className="mt-2 text-[32px] font-bold tracking-tight text-neutral-900">
            Sign in to Medora
          </Text>

          <View className="mt-9 gap-4">
            <TextField
              label="Email"
              value={email}
              onChangeText={setEmail}
              placeholder="you@example.com"
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              returnKeyType="next"
            />
            <TextField
              label="Password"
              value={password}
              onChangeText={setPassword}
              placeholder="Your password"
              secureTextEntry
              autoComplete="password"
              returnKeyType="done"
              onSubmitEditing={handleLogin}
            />
          </View>

          <Pressable onPress={handleForgotPassword} disabled={resetting} hitSlop={8} className="mt-3 self-end">
            <Text className="text-[13px] font-medium text-neutral-500">
              {resetting ? 'Sending...' : 'Forgot password?'}
            </Text>
          </Pressable>

          {resetSent ? (
            <View className="mt-3 rounded-2xl bg-green-50 px-4 py-3">
              <Text className="text-[13px] text-green-800">
                Check your email for a link to reset your password.
              </Text>
            </View>
          ) : null}

          {error ? (
            <View className="mt-4">
              <ErrorBanner message={error} />
            </View>
          ) : null}

          <View className="mt-6 gap-3">
            <Button label="Sign In" onPress={handleLogin} loading={loading} />
            <Button
              label="Continue with Google"
              variant="secondary"
              onPress={() => promptGoogleSignIn()}
              disabled={!isReady}
            />
          </View>

          <View className="mt-8 flex-row items-center justify-center gap-1.5">
            <Text className="text-[15px] text-neutral-500">Don&apos;t have an account?</Text>
            <Link href="/role-selection" asChild>
              <Pressable hitSlop={8}>
                <Text className="text-[15px] font-semibold text-neutral-900">Sign up</Text>
              </Pressable>
            </Link>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
