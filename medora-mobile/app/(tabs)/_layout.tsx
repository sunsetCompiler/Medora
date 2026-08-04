import { Redirect, Tabs } from 'expo-router';
import { Platform, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { House, Upload, History, Settings, Sparkles, Heart, Users } from 'lucide-react-native';

import { useAuthStore, useUserRole } from '@/lib/stores/auth-store';

// The tab bar's own top padding and "content" height (icons + label,
// excluding whatever the device's bottom safe-area inset adds) — held
// constant so the icons/labels always render in the same visual
// position, regardless of how tall the system nav bar underneath
// turns out to be. TAB_BAR_BASE_HEIGHT/BASE_PADDING_BOTTOM are exactly
// the OLD hardcoded height/paddingBottom values (78/0 on iOS, 60/6 on
// Android) with the platform's *typical* safe-area inset already
// backed out of them — see PR description for the derivation — so
// that on the common case (an iPhone with a home indicator; the
// legacy/emulator zero-inset Android case) this reproduces today's
// exact pixel values. `insets.bottom` supplies however much MORE (or
// less) clearance THIS specific device actually needs on top of that:
// 0 on an iPhone with a physical Home button, ~16-24 on Android
// gesture nav, ~48 on Android 3-button/2-button nav — instead of a
// single guessed constant that can only ever be correct for one of
// those at a time.
const TAB_BAR_PADDING_TOP = 6;
const TAB_BAR_BASE_HEIGHT = Platform.OS === 'ios' ? 44 : 60;
const TAB_BAR_BASE_PADDING_BOTTOM = Platform.OS === 'ios' ? 0 : 6;

export default function TabLayout() {
  const user = useAuthStore((s) => s.user);
  const role = useUserRole();
  const insets = useSafeAreaInsets();
  const tabBarPaddingBottom = TAB_BAR_BASE_PADDING_BOTTOM + insets.bottom;
  const tabBarHeight = TAB_BAR_BASE_HEIGHT + insets.bottom;

  if (!user) {
    return <Redirect href="/(auth)/login" />;
  }

  // A professional caregiver's primary experience is managing their
  // patients, not a personal medicine/upload/wellness home (Part 12) —
  // those tabs are hidden entirely rather than shown empty. Family
  // members keep every tab: they're a normal patient-style user of
  // their own account IN ADDITION to supporting someone else (Part 11).
  const isProfessionalCaregiver = role === 'caregiver';

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: '#171717',
        tabBarInactiveTintColor: '#a3a3a3',
        tabBarStyle: {
          backgroundColor: '#FFFFFF',
          borderTopColor: '#e5e5e5',
          borderTopWidth: 0.5,
          height: tabBarHeight,
          paddingTop: TAB_BAR_PADDING_TOP,
          paddingBottom: tabBarPaddingBottom,
        },
        tabBarLabelStyle: { fontSize: 10.5, fontWeight: '600' },
        tabBarItemStyle: { paddingHorizontal: 0 },
        tabBarIconStyle: { marginBottom: -1 },
        // Tab labels are chrome (5-6 short words in a fixed-width bar),
        // not reading content — the app already has its own opt-in
        // Accessibility Mode (larger text throughout the actual
        // content) for that. Letting the OS's own text-size setting
        // scale these specifically is what caused labels to truncate/
        // overlap on larger accessibility font sizes.
        tabBarAllowFontScaling: false,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: isProfessionalCaregiver ? 'Patients' : 'Home',
          tabBarIcon: ({ color, size, focused }) =>
            isProfessionalCaregiver ? (
              <Users color={color} size={size} strokeWidth={focused ? 2.4 : 2} />
            ) : (
              <House color={color} size={size} strokeWidth={focused ? 2.4 : 2} />
            ),
        }}
      />
      <Tabs.Screen
        name="upload"
        options={{
          title: 'Upload',
          href: isProfessionalCaregiver ? null : undefined,
          tabBarIcon: ({ color, size, focused }) => (
            <Upload color={color} size={size} strokeWidth={focused ? 2.4 : 2} />
          ),
        }}
      />
      <Tabs.Screen
        name="ask-medora"
        options={{
          title: 'Ask Medora',
          // The two-word label is the widest of the six on a narrow
          // (e.g. iPhone SE/mini) screen at the shared 10.5px style —
          // adjustsFontSizeToFit lets iOS shrink JUST this label a
          // touch if it doesn't fit, rather than truncating to
          // "Ask Med…", without changing how any other tab renders.
          tabBarLabel: ({ color }) => (
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
              allowFontScaling={false}
              style={{ fontSize: 10.5, fontWeight: '600', color, width: '100%', textAlign: 'center' }}
            >
              Ask Medora
            </Text>
          ),
          tabBarIcon: ({ color, size, focused }) => (
            <Sparkles color={color} size={size} strokeWidth={focused ? 2.4 : 2} />
          ),
        }}
      />
      <Tabs.Screen
        name="wellness"
        options={{
          title: 'Wellness',
          href: isProfessionalCaregiver ? null : undefined,
          tabBarIcon: ({ color, size, focused }) => (
            <Heart color={color} size={size} strokeWidth={focused ? 2.4 : 2} />
          ),
        }}
      />
      <Tabs.Screen
        name="history"
        options={{
          title: 'History',
          href: isProfessionalCaregiver ? null : undefined,
          tabBarIcon: ({ color, size, focused }) => (
            <History color={color} size={size} strokeWidth={focused ? 2.4 : 2} />
          ),
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: 'Settings',
          tabBarIcon: ({ color, size, focused }) => (
            <Settings color={color} size={size} strokeWidth={focused ? 2.4 : 2} />
          ),
        }}
      />
    </Tabs>
  );
}
