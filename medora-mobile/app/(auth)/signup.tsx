import { useState } from 'react';
import { View, Text, Pressable, KeyboardAvoidingView, Platform, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Link, router } from 'expo-router';

import { signUpWithEmail } from '@/lib/firebase/auth';
import { useGoogleAuth } from '@/lib/hooks/use-google-auth';
import { Button, TextField, ErrorBanner } from '@/components/ui';

export default function SignUpScreen() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const { isReady, promptGoogleSignIn } = useGoogleAuth(
    () => router.replace('/(tabs)'),
    (message) => setError(message)
  );

  async function handleSignUp() {
    if (!name.trim() || !email.trim() || !password) {
      setError('Fill in your name, email, and password.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setError('');
    setLoading(true);
    try {
      await signUpWithEmail(email.trim(), password, name.trim());
      router.replace('/(tabs)');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create your account. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <SafeAreaView className="flex-1 bg-canvas" edges={['left', 'right', 'bottom']}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        className="flex-1"
      >
        <ScrollView
          contentContainerClassName="flex-grow justify-center px-6"
          keyboardShouldPersistTaps="handled"
        >
          <Text className="text-[11px] font-semibold uppercase tracking-[2.5px] text-neutral-500">
            GET STARTED
          </Text>
          <Text className="mt-2 text-[32px] font-bold tracking-tight text-neutral-900">
            Create your account
          </Text>

          <View className="mt-9 gap-4">
            <TextField
              label="Full name"
              value={name}
              onChangeText={setName}
              placeholder="Jordan Smith"
              autoComplete="name"
              returnKeyType="next"
            />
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
              placeholder="At least 6 characters"
              secureTextEntry
              autoComplete="password-new"
              returnKeyType="done"
              onSubmitEditing={handleSignUp}
            />
          </View>

          {error ? (
            <View className="mt-4">
              <ErrorBanner message={error} />
            </View>
          ) : null}

          <View className="mt-6 gap-3">
            <Button label="Create Account" onPress={handleSignUp} loading={loading} />
            <Button
              label="Continue with Google"
              variant="secondary"
              onPress={() => promptGoogleSignIn()}
              disabled={!isReady}
            />
          </View>

          <View className="mt-8 flex-row items-center justify-center gap-1.5">
            <Text className="text-[15px] text-neutral-500">Already have an account?</Text>
            <Link href="/(auth)/login" asChild>
              <Pressable hitSlop={8}>
                <Text className="text-[15px] font-semibold text-neutral-900">Sign in</Text>
              </Pressable>
            </Link>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
