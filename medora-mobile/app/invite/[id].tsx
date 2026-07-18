import { useEffect, useState } from 'react';
import { View, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { Mail, XCircle, CheckCircle2 } from 'lucide-react-native';

import { useAuthStore } from '@/lib/stores/auth-store';
import {
  getInvitationById,
  acceptCaregiverInvitation,
  declineCaregiverInvitation,
  type CaregiverInvitation,
} from '@/lib/firebase/caregiverInvitations';
import { setPendingInvite } from '@/lib/pending-invite';
import type { RelationshipType } from '@/lib/types/roles';
import { Button, ErrorBanner } from '@/components/ui';

type ViewState =
  | { kind: 'loading' }
  | { kind: 'signed-out' }
  | { kind: 'ready'; invitation: CaregiverInvitation }
  | { kind: 'wrong-email' }
  | { kind: 'expired' }
  | { kind: 'already-responded'; status: CaregiverInvitation['status'] }
  | { kind: 'not-found' }
  | { kind: 'accepted' }
  | { kind: 'declined' };

/**
 * Handles medoramobile://invite/{id}?role=...&name=... — Expo Router
 * matches this automatically from the app's `scheme` (app.json), no
 * extra Linking wiring required. `role`/`name` are display-only hints
 * carried in the URL so an unauthenticated tap can show "X invited you
 * as a Y" without needing an authenticated Firestore read first (the
 * authoritative invitation document itself requires sign-in to read —
 * see firestore.rules). The actual accept/decline always re-reads and
 * re-validates the real document (Part 6/7: a query param is never
 * treated as authorization).
 */
export default function InviteScreen() {
  const params = useLocalSearchParams<{ id: string; role?: string; name?: string }>();
  const user = useAuthStore((s) => s.user);
  const [state, setState] = useState<ViewState>({ kind: 'loading' });
  const [responding, setResponding] = useState(false);

  useEffect(() => {
    if (!params.id) return;

    if (!user) {
      setPendingInvite({
        invitationId: params.id,
        relationshipType: (params.role as RelationshipType) ?? 'family_member',
        patientName: params.name,
      }).then(() => setState({ kind: 'signed-out' }));
      return;
    }

    let cancelled = false;
    getInvitationById(params.id)
      .then((invitation) => {
        if (cancelled) return;
        if (!invitation) return setState({ kind: 'not-found' });
        if (invitation.status !== 'pending') return setState({ kind: 'already-responded', status: invitation.status });
        if (invitation.expiresAt && invitation.expiresAt.toMillis() < Date.now()) return setState({ kind: 'expired' });
        if (invitation.direction !== 'patient_initiated') return setState({ kind: 'not-found' });
        if (user.email && invitation.linkedEmail.toLowerCase() !== user.email.toLowerCase()) {
          return setState({ kind: 'wrong-email' });
        }
        setState({ kind: 'ready', invitation });
      })
      .catch(() => setState({ kind: 'not-found' }));

    return () => {
      cancelled = true;
    };
  }, [params.id, params.role, params.name, user]);

  async function handleAccept(invitation: CaregiverInvitation) {
    if (!user?.email) return;
    setResponding(true);
    try {
      await acceptCaregiverInvitation(invitation.id);
      setState({ kind: 'accepted' });
    } catch {
      setState({ kind: 'not-found' });
    } finally {
      setResponding(false);
    }
  }

  async function handleDecline(invitation: CaregiverInvitation) {
    setResponding(true);
    try {
      await declineCaregiverInvitation(invitation.id);
      setState({ kind: 'declined' });
    } finally {
      setResponding(false);
    }
  }

  return (
    <SafeAreaView className="flex-1 bg-canvas">
      <View className="flex-1 items-center justify-center px-8">
        {state.kind === 'loading' && <Text className="text-[15px] text-neutral-500">Loading invitation…</Text>}

        {state.kind === 'signed-out' && (
          <>
            <IconBadge icon={Mail} />
            <Text className="mt-6 text-center text-[22px] font-bold text-neutral-900">
              {params.name ? `${params.name} invited you to Medora` : "You've been invited to Medora"}
            </Text>
            <Text className="mt-2 text-center text-[14px] text-neutral-500">
              Sign in or create an account to accept — your role is already set from this invitation.
            </Text>
            <View className="mt-7 w-full gap-3">
              <Button label="Create Account" onPress={() => router.replace('/(auth)/signup')} />
              <Button label="I already have an account" variant="secondary" onPress={() => router.replace('/(auth)/login')} />
            </View>
          </>
        )}

        {state.kind === 'ready' && (
          <>
            <IconBadge icon={Mail} />
            <Text className="mt-6 text-center text-[22px] font-bold text-neutral-900">
              {state.invitation.patientName} invited you
            </Text>
            <Text className="mt-2 text-center text-[14px] text-neutral-500">
              as their {state.invitation.relationshipType === 'caregiver' ? 'professional caregiver' : (state.invitation.relationshipLabel || 'family member').toLowerCase()}
            </Text>
            <View className="mt-7 w-full flex-row gap-3">
              <View className="flex-1">
                <Button label="Decline" variant="secondary" disabled={responding} onPress={() => handleDecline(state.invitation)} />
              </View>
              <View className="flex-1">
                <Button label="Accept" loading={responding} onPress={() => handleAccept(state.invitation)} />
              </View>
            </View>
          </>
        )}

        {state.kind === 'accepted' && (
          <StatusMessage icon={CheckCircle2} color="#16a34a" title="You're connected" subtitle="Head to Family & Caregivers any time to review your access." onDone={() => router.replace('/(tabs)')} />
        )}
        {state.kind === 'declined' && (
          <StatusMessage icon={XCircle} color="#a3a3a3" title="Invitation declined" subtitle="Nothing was shared." onDone={() => router.replace('/(tabs)')} />
        )}
        {state.kind === 'wrong-email' && (
          <ErrorState message="This invitation was sent to a different email address than the one you're signed in with." />
        )}
        {state.kind === 'expired' && <ErrorState message="This invitation has expired. Ask them to send a new one." />}
        {state.kind === 'already-responded' && (
          <ErrorState message={`This invitation was already ${state.status}.`} />
        )}
        {state.kind === 'not-found' && <ErrorState message="This invitation is no longer available." />}
      </View>
    </SafeAreaView>
  );
}

function IconBadge({ icon: Icon }: { icon: typeof Mail }) {
  return (
    <View className="h-16 w-16 items-center justify-center rounded-full bg-neutral-900/5">
      <Icon size={28} color="#171717" />
    </View>
  );
}

function StatusMessage({
  icon: Icon,
  color,
  title,
  subtitle,
  onDone,
}: {
  icon: typeof CheckCircle2;
  color: string;
  title: string;
  subtitle: string;
  onDone: () => void;
}) {
  return (
    <>
      <View className="h-16 w-16 items-center justify-center rounded-full bg-neutral-900/5">
        <Icon size={28} color={color} />
      </View>
      <Text className="mt-6 text-center text-[20px] font-bold text-neutral-900">{title}</Text>
      <Text className="mt-2 text-center text-[14px] text-neutral-500">{subtitle}</Text>
      <View className="mt-7 w-full">
        <Button label="Continue" onPress={onDone} />
      </View>
    </>
  );
}

function ErrorState({ message }: { message: string }) {
  return (
    <>
      <ErrorBanner message={message} />
      <View className="mt-5 w-full">
        <Button label="Go to Medora" variant="secondary" onPress={() => router.replace('/(tabs)')} />
      </View>
    </>
  );
}
