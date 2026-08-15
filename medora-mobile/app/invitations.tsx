import { useCallback, useState } from 'react';
import { View, Text, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { router } from 'expo-router';
import { Mail, Inbox, Clock, CheckCircle2, XCircle } from 'lucide-react-native';

import { useAuthStore } from '@/lib/stores/auth-store';
import {
  getPendingInvitationsForEmail,
  getMyOutgoingConnectionRequests,
  acceptCaregiverInvitation,
  declineCaregiverInvitation,
  type CaregiverInvitation,
} from '@/lib/firebase/caregiverInvitations';
import { Card, Button, EmptyState, ErrorBanner } from '@/components/ui';

/**
 * Invitations addressed to the signed-in user's own email (pending,
 * patient-initiated) PLUS the status of connection requests the user
 * has sent to patients (linked-user-initiated, any status) — queried
 * fresh from Firestore every time this screen is focused. The
 * outgoing half is what lets a requester see "your request was
 * accepted" without having to stumble into Connect to a Patient by
 * luck: the invitation document's status flips to `accepted` the
 * moment the patient approves (approveConnectionRequest), and this
 * screen surfaces it with a path straight to the shared information.
 */
export default function InvitationsScreen() {
  const user = useAuthStore((s) => s.user);
  const [incoming, setIncoming] = useState<CaregiverInvitation[]>([]);
  const [outgoing, setOutgoing] = useState<CaregiverInvitation[]>([]);
  const [respondingId, setRespondingId] = useState<string | null>(null);
  const [error, setError] = useState('');

  useFocusEffect(
    useCallback(() => {
      if (!user) return;
      if (user.email) {
        getPendingInvitationsForEmail(user.email).then(setIncoming).catch(() => {});
      }
      getMyOutgoingConnectionRequests(user.uid).then(setOutgoing).catch(() => {});
    }, [user])
  );

  async function handleAccept(invitation: CaregiverInvitation) {
    if (!user?.email) return;
    setRespondingId(invitation.id);
    setError('');
    try {
      await acceptCaregiverInvitation(invitation.id);
      setIncoming((prev) => prev.filter((i) => i.id !== invitation.id));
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
      setIncoming((prev) => prev.filter((i) => i.id !== invitation.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not decline this invitation.');
    } finally {
      setRespondingId(null);
    }
  }

  const hasAnything = incoming.length > 0 || outgoing.length > 0;

  return (
    <SafeAreaView className="flex-1 bg-canvas" edges={['left', 'right', 'bottom']}>
      <ScrollView className="flex-1 px-5 pt-4" contentContainerClassName="pb-10">
        <Text className="text-[26px] font-bold tracking-tight text-neutral-900">My Invitations</Text>
        <Text className="mt-2 text-[14px] leading-5 text-neutral-500">
          Invitations to help look after someone&apos;s care, and the status of requests you&apos;ve sent to
          connect with a patient.
        </Text>

        {error ? (
          <View className="mt-4">
            <ErrorBanner message={error} />
          </View>
        ) : null}

        {!hasAnything ? (
          <View className="mt-6">
            <EmptyState
              icon={Inbox}
              title="Nothing here yet"
              message="When a family member invites you to help with their care — or you send a request to connect with a patient — it will show up here with its status."
            />
          </View>
        ) : (
          <>
            {outgoing.length > 0 && (
              <View className="mt-6">
                <Text className="mb-2 text-[11px] font-semibold uppercase tracking-[1.5px] text-neutral-500">
                  REQUESTS YOU&apos;VE SENT
                </Text>
                <View className="gap-2">
                  {outgoing.map((req) => (
                    <OutgoingRequestCard key={req.id} request={req} />
                  ))}
                </View>
              </View>
            )}

            {incoming.length > 0 && (
              <View className="mt-6">
                <Text className="mb-2 text-[11px] font-semibold uppercase tracking-[1.5px] text-neutral-500">
                  INVITATIONS FOR YOU
                </Text>
                <View className="gap-2">
                  {incoming.map((inv) => (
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
                  ))}
                </View>
              </View>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

/** One request the signed-in user sent to a patient, with its current status. */
function OutgoingRequestCard({ request }: { request: CaregiverInvitation }) {
  const name = request.patientName || request.patientEmail || 'This patient';

  let Icon = Clock;
  let tone = 'bg-amber-50';
  let color = '#b45309';
  let message = `Waiting for ${name} to approve your request`;

  if (request.status === 'accepted') {
    Icon = CheckCircle2;
    tone = 'bg-green-50';
    color = '#16a34a';
    message = `${name} approved your request — you can now view their shared information.`;
  } else if (request.status === 'declined') {
    Icon = XCircle;
    tone = 'bg-red-50';
    color = '#dc2626';
    message = `${name} declined your request.`;
  } else if (request.status === 'revoked') {
    Icon = XCircle;
    tone = 'bg-red-50';
    color = '#dc2626';
    message = `Your request to ${name} was cancelled.`;
  }

  return (
    <Card className="gap-3">
      <View className="flex-row items-center gap-3">
        <View className={`h-9 w-9 items-center justify-center rounded-full ${tone}`}>
          <Icon size={16} color={color} />
        </View>
        <View className="flex-1">
          <Text className="text-[14px] font-medium text-neutral-900">{name}</Text>
          <Text className="text-[12.5px] text-neutral-500">{message}</Text>
        </View>
      </View>
      {request.status === 'accepted' && (
        <Button label="View their information" onPress={() => router.push('/caregiver-dashboard')} />
      )}
    </Card>
  );
}
