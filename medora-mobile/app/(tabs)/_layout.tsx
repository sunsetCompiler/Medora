import { Redirect, Tabs } from 'expo-router';
import { Platform } from 'react-native';
import { House, Upload, History, Settings, Sparkles, Heart, Users } from 'lucide-react-native';

import { useAuthStore, useUserRole } from '@/lib/stores/auth-store';

export default function TabLayout() {
  const user = useAuthStore((s) => s.user);
  const role = useUserRole();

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
          height: Platform.OS === 'ios' ? 78 : 60,
          paddingTop: 6,
          paddingBottom: Platform.OS === 'ios' ? 0 : 6,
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
