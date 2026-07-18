import { useEffect, useState } from 'react';
import { DarkTheme, DefaultTheme, ThemeProvider } from '@react-navigation/native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack, router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { View, ActivityIndicator, Linking } from 'react-native';
import 'react-native-reanimated';
import '../global.css';

import { useColorScheme } from '@/hooks/use-color-scheme';
import { useAuthStore } from '@/lib/stores/auth-store';
import { useDisplaySizeStore } from '@/lib/stores/display-size-store';
import { useAccessibilityStore } from '@/lib/stores/accessibility-store';
import { subscribeToAuthChanges } from '@/lib/firebase/auth';
import { ModalCloseButton } from '@/components/ui/modal-close-button';
import { hasCompletedOnboarding, hasSeenWalkthrough, hasCompletedProfileOnboarding } from '@/lib/onboarding-storage';
import { getPendingInvitationsForEmail } from '@/lib/firebase/caregiverInvitations';
import { registerPushToken } from '@/lib/notifications/push-token';
import {
  registerForNotifications,
  attachNotificationResponseHandler,
} from '@/lib/notifications/schedule-reminders';
import {
  registerAppointmentNotificationCategories,
  attachAppointmentResponseHandler,
} from '@/lib/notifications/appointment-reminders';

export const unstable_settings = {
  anchor: '(tabs)',
};

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, staleTime: 30_000 },
  },
});

export default function RootLayout() {
  const colorScheme = useColorScheme();
  const { user, isInitializing, isProfileLoading, setUser, setInitializing } = useAuthStore();
  const [onboardingChecked, setOnboardingChecked] = useState(false);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);
  const [displaySizeHydrated, setDisplaySizeHydrated] = useState(false);
  const [accessibilityHydrated, setAccessibilityHydrated] = useState(false);
  const [walkthroughChecked, setWalkthroughChecked] = useState(false);
  const [needsWalkthrough, setNeedsWalkthrough] = useState(false);
  const hydrateDisplaySize = useDisplaySizeStore((s) => s.hydrate);
  const hydrateAccessibility = useAccessibilityStore((s) => s.hydrate);

  useEffect(() => {
    hydrateDisplaySize().finally(() => setDisplaySizeHydrated(true));
  }, [hydrateDisplaySize]);

  useEffect(() => {
    hydrateAccessibility().finally(() => setAccessibilityHydrated(true));
  }, [hydrateAccessibility]);

  const loadProfile = useAuthStore((s) => s.loadProfile);

  useEffect(() => {
    // This is the single source of truth for auth state across the
    // app — every screen that needs to know "is someone logged in"
    // reads from useAuthStore rather than querying Firebase directly.
    const unsubscribe = subscribeToAuthChanges((user) => {
      setUser(user);
      setInitializing(false);
      // Loads the Firestore profile (including `role`) right alongside
      // the auth user — every role-aware screen reads role from here
      // rather than re-fetching it itself.
      if (user) loadProfile(user.uid);
    });
    return unsubscribe;
  }, [setUser, setInitializing, loadProfile]);

  useEffect(() => {
    hasCompletedOnboarding().then((done) => {
      setNeedsOnboarding(!done);
      setOnboardingChecked(true);
    });
  }, []);

  useEffect(() => {
    // Priming permission + the Android channel here (rather than only
    // when the user visits the Reminders screen) means a returning user
    // who granted permission previously gets their reminders scheduled
    // silently on every launch, with no extra tap required.
    registerForNotifications().catch(() => {});
    registerAppointmentNotificationCategories().catch(() => {});

    // Tapping a reminder should open the specific medicine it's about,
    // falling back to the Reminders screen if that medicine can't be
    // resolved (e.g. an older notification referencing a since-removed
    // medicine).
    const unsubscribeMedicine = attachNotificationResponseHandler((medicineId) => {
      if (medicineId) {
        router.push({ pathname: '/medicine/[id]', params: { id: medicineId } });
      } else {
        router.push('/notifications');
      }
    });

    // Tapping "Join Appointment" (or the notification body, for online
    // appointments with a link) opens the meeting link directly —
    // separate handler, only acts when the notification actually
    // carries a meetingLink, so it never conflicts with the medicine
    // reminder handler above.
    const unsubscribeAppointment = attachAppointmentResponseHandler((url) => {
      Linking.openURL(url).catch(() => {});
    });

    return () => {
      unsubscribeMedicine();
      unsubscribeAppointment();
    };
  }, []);

  useEffect(() => {
    // Runs once both auth and the onboarding flag are known. A
    // brand-new install always sees the Welcome -> Notifications ->
    // Terms flow first, before login — this effect is what makes that
    // flow reachable at all.
    if (!isInitializing && onboardingChecked && needsOnboarding) {
      router.replace('/welcome');
    }
  }, [isInitializing, onboardingChecked, needsOnboarding]);

  useEffect(() => {
    // The first-run walkthrough is checked only once a user is actually
    // signed in (it's shown right after a person's first successful
    // login, not before). Re-checks whenever `user` changes so signing
    // in triggers this immediately rather than waiting for a remount.
    if (!user) {
      setWalkthroughChecked(false);
      return;
    }
    Promise.all([hasSeenWalkthrough(user.uid), hasCompletedProfileOnboarding(user.uid)]).then(
      ([seenWalkthrough, completedProfile]) => {
        // A person who hasn't done the profile step yet needs THAT
        // first — app/onboarding-profile.tsx itself navigates on to
        // /walkthrough when it finishes, so this only ever needs to
        // decide between "send them to onboarding-profile" and "send
        // them to walkthrough" (or neither, if both are already done).
        setNeedsWalkthrough(!completedProfile || !seenWalkthrough);
        setWalkthroughChecked(true);
      }
    );
  }, [user]);

  useEffect(() => {
    if (!user || !walkthroughChecked || !needsWalkthrough) return;

    hasCompletedProfileOnboarding(user.uid).then((completedProfile) => {
      router.replace(completedProfile ? '/walkthrough' : '/onboarding-profile');
    });
  }, [user, walkthroughChecked, needsWalkthrough]);

  useEffect(() => {
    // A real, one-time-per-login check for pending caregiver
    // invitations addressed to this person's email — "automatically
    // show the invitation" happens here (an actual Firestore query
    // run right after login/signup resolves), not via any simulated
    // notification. Only navigates if there's genuinely at least one
    // pending invitation; otherwise this is a silent no-op.
    if (!user?.email || !walkthroughChecked || needsWalkthrough) return;

    getPendingInvitationsForEmail(user.email)
      .then((invitations) => {
        if (invitations.length > 0) router.push('/invitations');
      })
      .catch(() => {});
    // Intentionally keyed on uid alone so this fires once per login,
    // not on every re-render while the walkthrough gate is resolving.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.uid, walkthroughChecked, needsWalkthrough]);

  useEffect(() => {
    // Registers this device's push token on the user's profile so
    // Cloud Functions can deliver caregiver alerts to it (see
    // lib/notifications/push-token.ts for exactly what this does and
    // doesn't guarantee without EAS project linkage). Silently no-ops
    // if permission isn't granted or the project isn't linked yet —
    // never blocks anything else in the app.
    if (user?.uid) registerPushToken(user.uid).catch(() => {});
  }, [user?.uid]);

  if (
    isInitializing ||
    !onboardingChecked ||
    !displaySizeHydrated ||
    !accessibilityHydrated ||
    (user && !walkthroughChecked) ||
    (user && isProfileLoading)
  ) {
    return (
      <View className="flex-1 items-center justify-center bg-canvas">
        <ActivityIndicator size="large" color="#171717" />
      </View>
    );
  }

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
        <Stack
          screenOptions={{
            headerShown: true,
            headerShadowVisible: false,
            headerStyle: { backgroundColor: '#F5F5F3' },
            headerTitleStyle: { fontSize: 17, fontWeight: '600', color: '#171717' },
            headerTintColor: '#171717',
            headerBackTitleStyle: { fontSize: 15 },
            // Without this, iOS falls back to the PREVIOUS screen's
            // route name as the back-button label whenever that screen
            // has no explicit title of its own — which is exactly what
            // was happening here: pushing any screen from within the
            // tab navigator showed "(tabs)" (the route group's literal
            // folder name) as the back button text. Setting this
            // explicitly, once, for every screen in this stack means
            // the back button always reads "Back" no matter what route
            // it's returning to — a route name must never be visible
            // to the user.
            headerBackTitle: 'Back',
            contentStyle: { backgroundColor: '#F5F5F3' },
          }}
        >
          <Stack.Screen name="(auth)" options={{ headerShown: false, title: 'Sign In' }} />
          <Stack.Screen name="(tabs)" options={{ headerShown: false, title: 'Home' }} />
          <Stack.Screen name="welcome" options={{ headerShown: false }} />
          <Stack.Screen name="notification-permission" options={{ headerShown: false }} />
          <Stack.Screen name="agreement" options={{ headerShown: false }} />
          <Stack.Screen name="terms" options={{ title: 'Terms & Conditions' }} />
          <Stack.Screen name="privacy" options={{ title: 'Privacy Policy' }} />
          <Stack.Screen
            name="onboarding-profile"
            options={{ headerShown: false, presentation: 'fullScreenModal' }}
          />
          <Stack.Screen
            name="walkthrough"
            options={{ headerShown: false, presentation: 'fullScreenModal' }}
          />
          <Stack.Screen
            name="upload/camera-processing"
            options={{ headerShown: false, presentation: 'fullScreenModal' }}
          />
          <Stack.Screen name="upload/review" options={{ title: 'Review' }} />
          <Stack.Screen
            name="upload/medicine-editor"
            options={{
              title: 'Edit Medicine',
              presentation: 'modal',
              headerLeft: () => <ModalCloseButton />,
            }}
          />
          <Stack.Screen name="history/[id]" options={{ title: 'Prescription' }} />
          <Stack.Screen
            name="medicine/[id]"
            options={{
              title: 'Medicine Details',
              presentation: 'modal',
              headerLeft: () => <ModalCloseButton />,
            }}
          />
          <Stack.Screen name="notifications" options={{ title: 'Reminders' }} />
          <Stack.Screen name="add-medicine" options={{ title: 'Add Medicine' }} />
          <Stack.Screen name="appointments" options={{ title: 'Appointments' }} />
          <Stack.Screen name="family" options={{ title: 'Family & Caregivers' }} />
          <Stack.Screen name="invitations" options={{ title: 'My Invitations' }} />
          <Stack.Screen name="caregiver-dashboard" options={{ title: 'Caregiver Dashboard' }} />
          <Stack.Screen name="connect-patient" options={{ title: 'Connect to a Patient' }} />
          <Stack.Screen name="invite/[id]" options={{ title: 'Invitation', presentation: 'modal' }} />
          <Stack.Screen name="emergency-profile" options={{ title: 'Emergency Profile' }} />
          <Stack.Screen name="profile" options={{ title: 'Profile' }} />
        </Stack>
        <StatusBar style="auto" />
      </ThemeProvider>
    </QueryClientProvider>
  );
}
