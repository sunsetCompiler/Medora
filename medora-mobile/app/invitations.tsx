import { useCallback, useState } from 'react';
import { View, Text, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { Mail, Inbox } from 'lucide-react-native';

import { useAuthStore } from '@/lib/stores/auth-store';
import {
  getPendingInvitationsForEmail,
  acceptCaregiverInvitation,
  declineCaregiverInvitation,
  type CaregiverInvitation,
} from '@/lib/firebase/caregiverInvitations';
import { Card, Button, EmptyState, ErrorBanner } from '@/components/ui';

/**
 * Real invitations addressed to the signed-in user's own email,
 * queried fresh from Firestore every time this screen is focused —
 * "automatically show the invitation" in practice means running this
 * query at the right moments (here, and once right after signup/login
 * in app/_layout.tsx), not simulating a notification.
 */
export default function InvitationsScreen() {
  const user = useAuthStore((s) => s.user);
  const [invitations, setInvitations] = useState<CaregiverInvitation[]>([]);
  const [respondingId, setRespondingId] = useState<string | null>(null);
  const [error, setError] = useState('');

  useFocusEffect(
    useCallback(() => {
      if (!user?.email) return;
      getPendingInvitationsForEmail(user.email).then(setInvitations).catch(() => {});
    }, [user])
  );

  async function handleAccept(invitation: CaregiverInvitation) {
    if (!user?.email) return;
    setRespondingId(invitation.id);
    setError('');
    try {
      await acceptCaregiverInvitation(invitation.id);
      setInvitations((prev) => prev.filter((i) => i.id !== invitation.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not accept this invitation.');
    } finally {
      setRespondingId(null);
    }
  }

  async function handleDecline(invitation: CaregiverInvitation) {
    setRespondingId(invitation.id);
    setError('');
    try {
      await declineCaregiverInvitation(invitation.id);
      setInvitations((prev) => prev.filter((i) => i.id !== invitation.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not decline this invitation.');
    } finally {
      setRespondingId(null);
    }
  }

  return (
    <SafeAreaView className="flex-1 bg-canvas" edges={['left', 'right', 'bottom']}>
      <ScrollView className="flex-1 px-5 pt-4" contentContainerClassName="pb-10">
        <Text className="text-[26px] font-bold tracking-tight text-neutral-900">My Invitations</Text>
        <Text className="mt-2 text-[14px] leading-5 text-neutral-500">
          People who&apos;ve invited you to help look after their medication care.
        </Text>

        {error ? (
          <View className="mt-4">
            <ErrorBanner message={error} />
          </View>
        ) : null}

        <View className="mt-6 gap-3">
          {invitations.length === 0 ? (
            <EmptyState
              icon={Inbox}
              title="No pending invitations"
              message="When a family member invites you as a caregiver, it will show up here."
            />
          ) : (
            invitations.map((inv) => (
              <Card key={inv.id} className="gap-3">
                <View className="flex-row items-center gap-3">
                  <View className="h-11 w-11 items-center justify-center rounded-full bg-neutral-100">
                    <Mail size={18} color="#171717" />
                  </View>
                  <View className="flex-1">
                    <Text className="text-[15px] font-semibold text-neutral-900">
                      {inv.patientName} invited you
                    </Text>
                    <Text className="text-[13px] text-neutral-500">
                      as their {inv.relationshipType === 'caregiver' ? 'professional caregiver' : (inv.relationshipLabel || 'family member').toLowerCase()}
                    </Text>
                  </View>
                </View>
                <View className="flex-row items-center gap-3">
                  <View className="flex-1">
                    <Button
                      label="Decline"
                      variant="secondary"
                      disabled={respondingId === inv.id}
                      onPress={() => handleDecline(inv)}
                    />
                  </View>
                  <View className="flex-1">
                    <Button
                      label="Accept"
                      loading={respondingId === inv.id}
                      onPress={() => handleAccept(inv)}
                    />
                  </View>
                </View>
              </Card>
            ))
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
