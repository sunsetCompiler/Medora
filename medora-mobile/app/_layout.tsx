import { useEffect, useRef, useState } from 'react';
import { DarkTheme, DefaultTheme, ThemeProvider } from '@react-navigation/native';
import { QueryClientProvider, QueryClient } from '@tanstack/react-query';
import { Stack, router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { View, ActivityIndicator, AppState, type AppStateStatus } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import 'react-native-reanimated';
import '../global.css';

import { useColorScheme } from '@/hooks/use-color-scheme';
import { useAuthStore } from '@/lib/stores/auth-store';
import { useDisplaySizeStore } from '@/lib/stores/display-size-store';
import { useAccessibilityStore } from '@/lib/stores/accessibility-store';
import { useMedicationStore } from '@/lib/stores/medication-store';
import { useAppointmentStore } from '@/lib/stores/appointment-store';
import { resolveUserRole } from '@/lib/types/roles';
import { ErrorBoundary } from '@/components/error-boundary';
import { subscribeToAuthChanges } from '@/lib/firebase/auth';
import { ModalCloseButton } from '@/components/ui/modal-close-button';
import { hasCompletedOnboarding } from '@/lib/onboarding-storage';
import { getPendingInvitationsForEmail } from '@/lib/firebase/caregiverInvitations';
import { ensureUserEmailIndexed } from '@/lib/firebase/firestore';
import { registerPushToken } from '@/lib/notifications/push-token';
import { registerForNotifications } from '@/lib/notifications/schedule-reminders';
import { registerAppointmentNotificationCategories } from '@/lib/notifications/appointment-reminders';
import { attachNotificationResponseRouter } from '@/lib/notifications/notification-router';

export const unstable_settings = {
  anchor: '(tabs)',
};

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, staleTime: 30_000 },
  },
});

/**
 * The one place that decides "where should this person be right now?"
 * — see the module doc comment below for why this replaced several
 * independent effects that used to each fire their own router.replace.
 *
 * Every input here is either the AUTHORITATIVE Firestore profile (role,
 * onboardingCompletedAt, termsAcceptedAt, hasSeenWalkthrough) or the
 * device-level pre-auth intro flag — never a per-uid local flag, which
 * is exactly what could get silently wiped (app reinstall, Expo Go
 * reset) while the account itself remained fully set up, causing the
 * exact "onboarding restarted for an existing, already-set-up account"
 * bug this rewrite fixes.
 *
 * Returns null when nothing needs to change — the caller must not
 * force-navigate in that case, since router.replace(null) doesn't mean
 * "go home," it means "stay wherever normal in-app navigation has
 * already taken this person."
 */
type BootstrapRoute = '/welcome' | '/role-selection' | '/onboarding-profile' | '/agreement' | '/walkthrough' | null;

function computeBootstrapRoute(params: {
  hasUser: boolean;
  deviceIntroDone: boolean;
  profile: ReturnType<typeof useAuthStore.getState>['profile'];
}): BootstrapRoute {
  const { hasUser, deviceIntroDone, profile } = params;

  if (!hasUser) {
    // No session at all. A device that's never seen the pre-auth intro
    // gets it; a returning device (signed out, reinstalled-but-cache-
    // survived, whatever) falls through to (tabs)/_layout's own
    // `if (!user) redirect to /(auth)/login` — a plain sign-in screen,
    // never the intro/role/onboarding chain again (Part 1C).
    return deviceIntroDone ? null : '/welcome';
  }

  if (!profile) {
    // Authenticated but the Firestore profile couldn't be confirmed
    // (still loading — the caller blocks rendering during that — or a
    // genuine fetch failure, e.g. offline). Deliberately does NOT force
    // anyone into onboarding screens they couldn't even submit without
    // connectivity; falls through to the dashboard, which already
    // works offline-first off cached store state.
    return null;
  }

  if (!profile.role) return '/role-selection';
  if (!profile.onboardingCompletedAt) return '/onboarding-profile';
  if (!profile.termsAcceptedAt) return '/agreement';
  if (!profile.hasSeenWalkthrough) return '/walkthrough';
  return null; // fully onboarded — stay on/go to the dashboard
}

export default function RootLayout() {
  const colorScheme = useColorScheme();
  const { user, isInitializing, isProfileLoading, profile, setUser, setInitializing, loadProfile } =
    useAuthStore();
  const [deviceIntroChecked, setDeviceIntroChecked] = useState(false);
  const [deviceIntroDone, setDeviceIntroDone] = useState(false);
  const [displaySizeHydrated, setDisplaySizeHydrated] = useState(false);
  const [accessibilityHydrated, setAccessibilityHydrated] = useState(false);
  const hydrateDisplaySize = useDisplaySizeStore((s) => s.hydrate);
  const hydrateAccessibility = useAccessibilityStore((s) => s.hydrate);
  const lastCheckedInvitesForUid = useRef<string | null>(null);

  useEffect(() => {
    hydrateDisplaySize().finally(() => setDisplaySizeHydrated(true));
  }, [hydrateDisplaySize]);

  useEffect(() => {
    hydrateAccessibility().finally(() => setAccessibilityHydrated(true));
  }, [hydrateAccessibility]);

  useEffect(() => {
    // The single source of truth for auth state across the app —
    // every screen that needs to know "is someone logged in" reads
    // from useAuthStore rather than querying Firebase directly.
    const unsubscribe = subscribeToAuthChanges((user) => {
      setUser(user);
      setInitializing(false);
      // loadProfile never rejects (it catches internally and resolves
      // profile: null on failure) — see lib/stores/auth-store.ts.
      if (user) loadProfile(user.uid);
    });
    return unsubscribe;
  }, [setUser, setInitializing, loadProfile]);

  useEffect(() => {
    hasCompletedOnboarding().then((done) => {
      setDeviceIntroDone(done);
      setDeviceIntroChecked(true);
    });
  }, []);

  useEffect(() => {
    // Priming permission + the Android channel here (rather than only
    // when the user visits the Reminders screen) means a returning user
    // who granted permission previously gets their reminders scheduled
    // silently on every launch, with no extra tap required.
    registerForNotifications().catch(() => {});
    registerAppointmentNotificationCategories().catch(() => {});

    // THE single notification-tap router for the whole app: reads
    // data.screen for backend relationship-event pushes (routes to
    // /family, /invitations, /caregiver-dashboard, /connect-patient),
    // preserves medicine/appointment reminder behavior, and sends
    // genuinely unknown payloads to the neutral home instead of the
    // Reminders screen — see lib/notifications/notification-router.ts.
    const unsubscribe = attachNotificationResponseRouter();

    return () => {
      unsubscribe();
    };
  }, []);

  const bootstrapReady = !isInitializing && deviceIntroChecked && (!user || !isProfileLoading);

  useEffect(() => {
    // THE single deterministic bootstrap redirect — computed fresh from
    // auth + profile + device-intro state, and only ever fires again
    // when one of those genuinely changes (sign in/out, profile
    // finishing a step, etc.), never on ordinary in-app navigation.
    if (!bootstrapReady) return;

    const target = computeBootstrapRoute({
      hasUser: Boolean(user),
      deviceIntroDone,
      profile,
    });
    if (target) router.replace(target);
  }, [bootstrapReady, user, profile, deviceIntroDone]);

  useEffect(() => {
    // A real, one-time-per-login check for pending caregiver
    // invitations addressed to this person's email — only once
    // bootstrap has resolved this account as fully onboarded (no point
    // interrupting onboarding itself with this), and only once per uid.
    if (!bootstrapReady || !user?.email || !profile) return;
    const fullyOnboarded =
      profile.role && profile.onboardingCompletedAt && profile.termsAcceptedAt && profile.hasSeenWalkthrough;
    if (!fullyOnboarded) return;
    if (lastCheckedInvitesForUid.current === user.uid) return;
    lastCheckedInvitesForUid.current = user.uid;

    getPendingInvitationsForEmail(user.email)
      .then((invitations) => {
        if (invitations.length > 0) router.push('/invitations');
      })
      .catch(() => {});
  }, [bootstrapReady, user, profile]);

  useEffect(() => {
    // Registers this device's push token on the user's profile so
    // caregiver alerts can be delivered to it. Silently no-ops if
    // permission isn't granted or the EAS project isn't linked yet —
    // never blocks anything else in the app.
    if (user?.uid) registerPushToken(user.uid).catch(() => {});
  }, [user?.uid]);

  useEffect(() => {
    // Reminders (medicine + appointment) previously only resynced from
    // Firestore on Home-tab mount or an explicit medicine/appointment
    // edit — simply backgrounding and foregrounding the app (staying on
    // the same screen the whole time) never re-ran scheduling. Since
    // reminders are one-shot local notifications for the NEXT occurrence
    // only (see lib/notifications/schedule-reminders.ts), a stale resync
    // means the day after the last-scheduled occurrence gets no reminder
    // at all until the user happens to navigate back to Home. Resyncing
    // on every foreground transition closes that gap without requiring
    // any server infrastructure.
    if (!user?.uid) return;
    const uid = user.uid;

    const handleAppStateChange = (next: AppStateStatus) => {
      if (next !== 'active') return;
      // Professional caregivers have no personal medicine/appointment
      // list of their own (see app/(tabs)/index.tsx) — resyncing would
      // fetch nothing meaningful and is skipped for the same reason.
      const role = resolveUserRole(useAuthStore.getState().profile?.role);
      if (role === 'caregiver') return;
      useMedicationStore.getState().loadMedicines(uid).catch(() => {});
      useAppointmentStore.getState().load(uid).catch(() => {});
    };

    const subscription = AppState.addEventListener('change', handleAppStateChange);
    return () => subscription.remove();
  }, [user?.uid]);

  useEffect(() => {
    // Self-heals the email -> uid lookup ("usersByEmail") that
    // "Connect to a Patient" / "Invite Someone" depend on to find an
    // existing account by email — accounts created before this lookup
    // existed have a real profile but no corresponding lookup
    // document, which is exactly what made a genuinely existing
    // patient email come back "not found." Cheap, idempotent, and
    // scoped to only ever write this account's OWN uid/email.
    if (user?.uid && user.email) ensureUserEmailIndexed(user.uid, user.email).catch(() => {});
  }, [user?.uid, user?.email]);

  if (isInitializing || !deviceIntroChecked || !displaySizeHydrated || !accessibilityHydrated || (user && isProfileLoading)) {
    return (
      <View className="flex-1 items-center justify-center bg-canvas">
        <ActivityIndicator size="large" color="#171717" />
      </View>
    );
  }

  return (
    // Required for useSafeAreaInsets() (used by the bottom tab bar —
    // see app/(tabs)/_layout.tsx — and any SafeAreaView elsewhere in
    // the tree) to report real, live device insets instead of falling
    // back to react-native-safe-area-context's static initial-frame
    // fallback, which isn't guaranteed to be accurate on Android edge-
    // to-edge (the whole reason this provider is here: without it, the
    // tab bar height fix below can't reliably know how tall the
    // system's gesture/3-button/2-button navigation bar actually is).
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
      <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
        <ErrorBoundary>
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
          <Stack.Screen name="role-selection" options={{ headerShown: false }} />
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
          <Stack.Screen name="reviewer-mode" options={{ title: 'Reviewer Mode' }} />
          <Stack.Screen name="profile" options={{ title: 'Profile' }} />
        </Stack>
        </ErrorBoundary>
        <StatusBar style="auto" />
      </ThemeProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
