import { Redirect, Stack } from 'expo-router';
import { useAuthStore } from '@/lib/stores/auth-store';

export default function AuthLayout() {
  const user = useAuthStore((s) => s.user);

  if (user) {
    return <Redirect href="/(tabs)" />;
  }

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        headerBackTitle: 'Back',
        contentStyle: { backgroundColor: '#F5F5F3' },
      }}
    >
      <Stack.Screen name="login" options={{ title: 'Sign In' }} />
      <Stack.Screen
        name="signup"
        options={{
          headerShown: true,
          headerTitle: '',
          headerShadowVisible: false,
          headerStyle: { backgroundColor: '#F5F5F3' },
          headerTintColor: '#171717',
        }}
      />
    </Stack>
  );
}
