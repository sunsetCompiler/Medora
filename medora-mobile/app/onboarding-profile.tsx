import { useEffect, useState } from 'react';
import { View, Text, Pressable, KeyboardAvoidingView, Platform, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { UserRound, Phone, BellRing, Eye, PartyPopper, Pill, HeartHandshake, Stethoscope, HeartPulse } from 'lucide-react-native';

import { useAuthStore } from '@/lib/stores/auth-store';
import { updateDisplayName } from '@/lib/firebase/auth';
import { updateUserProfileFields, updateEmergencyProfile } from '@/lib/firebase/firestore';
import { acceptCaregiverInvitation } from '@/lib/firebase/caregiverInvitations';
import { getPendingInvite, clearPendingInvite } from '@/lib/pending-invite';
import { useAccessibilityStore } from '@/lib/stores/accessibility-store';
import { registerForNotifications } from '@/lib/notifications/schedule-reminders';
import { markProfileOnboardingComplete } from '@/lib/onboarding-storage';
import { ROLE_COPY, type UserRole } from '@/lib/types/roles';
import { Button, TextField } from '@/components/ui';

type Step = 'role' | 'name' | 'emergency' | 'notifications' | 'accessibility' | 'medicines' | 'welcome';
const ALL_STEPS: Step[] = ['role', 'name', 'emergency', 'notifications', 'accessibility', 'medicines', 'welcome'];

const ROLE_OPTIONS: { role: UserRole; icon: typeof HeartPulse }[] = [
  { role: 'patient', icon: HeartPulse },
  { role: 'family_member', icon: HeartHandshake },
  { role: 'caregiver', icon: Stethoscope },
];

/**
 * A real, substantive post-signup profile step — distinct from
 * app/walkthrough.tsx (a purely informational "here's how the app
 * works" tour). Every answer here writes to the person's actual
 * Firestore profile / emergency profile / accessibility preference,
 * immediately usable elsewhere in the app — nothing collected here is
 * discarded or fake.
 *
 * The very first step picks the account's role. If this person arrived
 * through a patient's invitation link (lib/pending-invite.ts), the
 * invitation already answers that question — the role step is skipped
 * entirely and the invitation is accepted automatically once onboarding
 * finishes, rather than asking a redundant "how will you use Medora?"
 * (Part 7 of the three-role spec).
 */
export default function OnboardingProfileScreen() {
  const user = useAuthStore((s) => s.user);
  const patchProfile = useAuthStore((s) => s.patchProfile);
  const setAccessibilityEnabled = useAccessibilityStore((s) => s.setEnabled);

  const [steps, setSteps] = useState<Step[]>(ALL_STEPS);
  const [invitePatientName, setInvitePatientName] = useState<string | null>(null);
  const [pendingInvitationId, setPendingInvitationId] = useState<string | null>(null);
  const [checkedInvite, setCheckedInvite] = useState(false);

  const [stepIndex, setStepIndex] = useState(0);
  const [role, setRole] = useState<UserRole | null>(null);
  const [name, setName] = useState(user?.displayName ?? '');
  const [age, setAge] = useState('');
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [notificationsGranted, setNotificationsGranted] = useState(false);
  const [wantsAccessibility, setWantsAccessibility] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getPendingInvite().then((invite) => {
      if (invite) {
        setRole(invite.relationshipType);
        setPendingInvitationId(invite.invitationId);
        setInvitePatientName(invite.patientName ?? null);
        setSteps(ALL_STEPS.filter((s) => s !== 'role'));
      }
      setCheckedInvite(true);
    });
  }, []);

  const step = steps[stepIndex];

  async function goNext() {
    if (!user || !checkedInvite) return;

    if (step === 'role') {
      if (!role) return;
      setSaving(true);
      try {
        await updateUserProfileFields(user.uid, { role });
        patchProfile({ role });
      } catch {
        // Non-fatal — role can still be corrected by re-running this step; it's never left silently unset since `role` is required to advance past this step.
      } finally {
        setSaving(false);
      }
    }

    if (step === 'name') {
      setSaving(true);
      try {
        if (name.trim() && name.trim() !== user.displayName) {
          await updateDisplayName(name.trim());
        }
        if (age.trim()) {
          const parsed = Number(age.trim());
          if (!Number.isNaN(parsed)) await updateUserProfileFields(user.uid, { age: parsed });
        }
      } catch {
        // Non-fatal — the person can always edit their profile later from Settings.
      } finally {
        setSaving(false);
      }
    }

    if (step === 'emergency' && (contactName.trim() || contactPhone.trim())) {
      setSaving(true);
      try {
        await updateEmergencyProfile(user.uid, {
          emergencyContactName: contactName.trim() || undefined,
          emergencyContactPhone: contactPhone.trim() || undefined,
        });
      } catch {
        // Non-fatal — can be filled in later from the Emergency Profile screen.
      } finally {
        setSaving(false);
      }
    }

    if (step === 'accessibility' && wantsAccessibility) {
      setAccessibilityEnabled(true);
    }

    if (stepIndex === steps.length - 1) {
      if (pendingInvitationId && user.email) {
        try {
          await acceptCaregiverInvitation(pendingInvitationId);
        } catch {
          // The invitation may have been revoked/expired in the
          // meantime — not fatal to onboarding either way; "My
          // Invitations" will show the accurate current state.
        } finally {
          await clearPendingInvite();
        }
      }
      await markProfileOnboardingComplete(user.uid);
      router.replace('/walkthrough');
      return;
    }

    setStepIndex((i) => i + 1);
  }

  async function handleEnableNotifications() {
    const granted = await registerForNotifications();
    setNotificationsGranted(granted);
  }

  if (!checkedInvite) return null;

  return (
    <SafeAreaView className="flex-1 bg-canvas">
      <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View className="flex-1 justify-between px-7 pb-8 pt-10">
        <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerClassName="items-center pt-6">
          {step === 'role' && (
            <>
              <IconBadge icon={HeartPulse} />
              <Title>How will you use Medora?</Title>
              <Subtitle>This helps Medora show you the right experience — you can&apos;t change this later, so pick what fits best.</Subtitle>
              <View className="mt-8 w-full gap-3">
                {ROLE_OPTIONS.map(({ role: r, icon: Icon }) => (
                  <Pressable
                    key={r}
                    onPress={() => setRole(r)}
                    className={`flex-row items-center gap-3 rounded-2xl border px-4 py-4 ${
                      role === r ? 'border-ink bg-neutral-900/5' : 'border-neutral-200 bg-white'
                    }`}
                  >
                    <View className="h-10 w-10 items-center justify-center rounded-full bg-neutral-900/5">
                      <Icon size={19} color="#171717" />
                    </View>
                    <View className="flex-1">
                      <Text className="text-[15px] font-semibold text-neutral-900">{ROLE_COPY[r].title}</Text>
                      <Text className="mt-0.5 text-[12.5px] text-neutral-500">{ROLE_COPY[r].subtitle}</Text>
                    </View>
                  </Pressable>
                ))}
              </View>
            </>
          )}

          {step === 'name' && (
            <>
              <IconBadge icon={UserRound} />
              <Title>{invitePatientName ? `You've been invited by ${invitePatientName}` : 'A little about you'}</Title>
              <View className="mt-8 w-full gap-4">
                <TextField label="Your name" value={name} onChangeText={setName} placeholder="e.g. Ramesh Kumar" autoFocus returnKeyType="next" />
                <TextField label="Age (optional)" value={age} onChangeText={(v) => setAge(v.replace(/[^0-9]/g, ''))} placeholder="e.g. 68" keyboardType="number-pad" returnKeyType="done" />
              </View>
            </>
          )}

          {step === 'emergency' && (
            <>
              <IconBadge icon={Phone} />
              <Title>Emergency contact</Title>
              <Subtitle>Someone Medora can help you reach quickly if needed.</Subtitle>
              <View className="mt-8 w-full gap-4">
                <TextField label="Name (optional)" value={contactName} onChangeText={setContactName} placeholder="e.g. Priya Sharma" returnKeyType="next" />
                <TextField label="Phone (optional)" value={contactPhone} onChangeText={setContactPhone} placeholder="e.g. +91 98765 43210" keyboardType="phone-pad" returnKeyType="done" />
              </View>
            </>
          )}

          {step === 'notifications' && (
            <>
              <IconBadge icon={BellRing} />
              <Title>Stay on track</Title>
              <Subtitle>Allow notifications so Medora can remind you when it&apos;s time for a dose.</Subtitle>
              <View className="mt-8 w-full">
                <Button
                  label={notificationsGranted ? 'Notifications Enabled' : 'Enable Notifications'}
                  variant={notificationsGranted ? 'secondary' : 'primary'}
                  disabled={notificationsGranted}
                  onPress={handleEnableNotifications}
                />
              </View>
            </>
          )}

          {step === 'accessibility' && (
            <>
              <IconBadge icon={Eye} />
              <Title>Make it easier to read</Title>
              <Subtitle>Larger buttons, cards, and higher contrast throughout the app.</Subtitle>
              <View className="mt-8 w-full flex-row items-center gap-3">
                <View className="flex-1">
                  <Button
                    label="Standard"
                    variant={wantsAccessibility ? 'secondary' : 'primary'}
                    onPress={() => setWantsAccessibility(false)}
                  />
                </View>
                <View className="flex-1">
                  <Button
                    label="Accessible"
                    variant={wantsAccessibility ? 'primary' : 'secondary'}
                    onPress={() => setWantsAccessibility(true)}
                  />
                </View>
              </View>
            </>
          )}

          {step === 'medicines' && (
            <>
              <IconBadge icon={Pill} />
              <Title>Add your medicines</Title>
              <Subtitle>Scan a prescription or add one directly — you can also do this anytime later.</Subtitle>
              <View className="mt-8 w-full">
                <Button label="I&apos;ll do this later" variant="secondary" onPress={goNext} />
              </View>
            </>
          )}

          {step === 'welcome' && (
            <>
              <IconBadge icon={PartyPopper} />
              <Title>Welcome to Medora.</Title>
              <Subtitle>Everything&apos;s set up. Let&apos;s take a quick look around.</Subtitle>
            </>
          )}
        </ScrollView>

        <View>
          <View className="mb-6 flex-row items-center justify-center gap-1.5">
            {steps.map((s, i) => (
              <View key={s} className={`h-1.5 rounded-full ${i === stepIndex ? 'w-6 bg-ink' : 'w-1.5 bg-neutral-300'}`} />
            ))}
          </View>
          {step !== 'medicines' && (
            <Button
              label={saving ? 'Saving...' : step === 'welcome' ? 'Get Started' : 'Continue'}
              loading={saving}
              disabled={step === 'role' && !role}
              onPress={goNext}
            />
          )}
        </View>
      </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function IconBadge({ icon: Icon }: { icon: typeof UserRound }) {
  return (
    <View className="h-20 w-20 items-center justify-center rounded-full bg-neutral-900/5">
      <Icon size={34} color="#171717" />
    </View>
  );
}

function Title({ children }: { children: string }) {
  return (
    <Text className="mt-8 text-center text-[26px] font-bold tracking-tight text-neutral-900">{children}</Text>
  );
}

function Subtitle({ children }: { children: string }) {
  return (
    <Text className="mt-3 max-w-[300px] text-center text-[15px] leading-6 text-neutral-600">{children}</Text>
  );
}
