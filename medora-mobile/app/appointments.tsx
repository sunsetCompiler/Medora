import { useCallback, useEffect, useState } from 'react';
import { View, Text, Pressable, ScrollView, Alert, Linking, KeyboardAvoidingView, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import * as Crypto from 'expo-crypto';
import {
  CalendarPlus,
  Stethoscope,
  MapPin,
  Navigation,
  Trash2,
  CalendarX,
  Video,
  Link2,
  Paperclip,
  FileText,
  Image as ImageIcon,
  X,
  Pencil,
  RotateCcw,
} from 'lucide-react-native';

import { useAuthStore } from '@/lib/stores/auth-store';
import {
  useAppointmentStore,
  getUnconfirmedPastAppointments,
} from '@/lib/stores/appointment-store';
import { uploadAppointmentAttachment } from '@/lib/firebase/storage';
import { toIsoDate } from '@/components/ui/date-stepper';
import type {
  Appointment,
  AppointmentType,
  AppointmentAttachment,
  AppointmentStatus,
} from '@/lib/firebase/firestore';
import {
  Card,
  TextField,
  Button,
  ErrorBanner,
  EmptyState,
  DateStepper,
  TimeStepper,
  FadeIn,
} from '@/components/ui';

const TRAVEL_TIME_OPTIONS = [10, 20, 30, 45, 60];
const FOLLOW_UP_OPTIONS: { label: string; days: number }[] = [
  { label: '2 weeks', days: 14 },
  { label: '1 month', days: 30 },
  { label: '3 months', days: 90 },
  { label: '6 months', days: 180 },
];

const STATUS_STYLES: Record<AppointmentStatus, { label: string; bg: string; text: string }> = {
  upcoming: { label: 'Upcoming', bg: 'bg-blue-50', text: 'text-blue-700' },
  completed: { label: 'Completed', bg: 'bg-green-50', text: 'text-green-700' },
  cancelled: { label: 'Cancelled', bg: 'bg-neutral-100', text: 'text-neutral-500' },
  missed: { label: 'Missed', bg: 'bg-amber-50', text: 'text-amber-700' },
};

function formatFriendlyDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
}

function formatFriendlyTime(time: string): string {
  const [h, m] = time.split(':').map(Number);
  const period = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, '0')} ${period}`;
}

interface FormState {
  editingId: string | null;
  doctorName: string;
  hospital: string;
  address: string;
  specialty: string;
  notes: string;
  date: string;
  time: string;
  type: AppointmentType;
  travelMinutes: number;
  travelCustom: string;
  meetingLink: string;
  bringMedicines: boolean;
  followUpDays: number | null;
  attachments: AppointmentAttachment[];
}

function blankForm(): FormState {
  return {
    editingId: null,
    doctorName: '',
    hospital: '',
    address: '',
    specialty: '',
    notes: '',
    date: toIsoDate(new Date()),
    time: '10:00',
    type: 'in-person',
    travelMinutes: 20,
    travelCustom: '',
    meetingLink: '',
    bringMedicines: false,
    followUpDays: null,
    attachments: [],
  };
}

export default function AppointmentsScreen() {
  const user = useAuthStore((s) => s.user);
  const { appointments, load, add, edit, remove, cancel, reschedule, markAttendance } =
    useAppointmentStore();

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<FormState>(blankForm());
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  // Which picker is mid-upload — 'image' | 'pdf' | null. A single
  // shared boolean made BOTH buttons render as loading/disabled at the
  // same time while either upload ran, which read as "tapping Add Photo
  // also triggers Add PDF" (and vice versa). Tracking the kind means
  // only the button that was actually tapped shows the loading state.
  const [uploadingAttachment, setUploadingAttachment] = useState<'image' | 'pdf' | null>(null);
  const [rescheduling, setRescheduling] = useState<Appointment | null>(null);
  const [confirmingReschedule, setConfirmingReschedule] = useState(false);
  const [rescheduleDate, setRescheduleDate] = useState(toIsoDate(new Date()));
  const [rescheduleTime, setRescheduleTime] = useState('10:00');

  useFocusEffect(
    useCallback(() => {
      if (user) load(user.uid);
    }, [user, load])
  );

  // Whenever a past "upcoming" appointment is found (and hasn't already
  // been asked about), prompt for attendance — one at a time, so the
  // person isn't hit with several alerts stacked on top of each other.
  useEffect(() => {
    if (!user) return;
    const unconfirmed = getUnconfirmedPastAppointments(appointments);
    const next = unconfirmed[0];
    if (!next) return;

    Alert.alert('Did you attend?', `Your appointment with Dr. ${next.doctorName} has passed.`, [
      { text: 'No', onPress: () => markAttendance(user.uid, next.id, false) },
      {
        text: 'Reschedule',
        onPress: () => {
          setRescheduling(next);
          setRescheduleDate(toIsoDate(new Date()));
          setRescheduleTime(next.time);
        },
      },
      { text: 'Yes', onPress: () => markAttendance(user.uid, next.id, true) },
    ]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appointments.length, user]);

  function openAddForm() {
    setForm(blankForm());
    setError('');
    setShowForm(true);
  }

  function openEditForm(appt: Appointment) {
    setForm({
      editingId: appt.id,
      doctorName: appt.doctorName,
      hospital: appt.hospital ?? '',
      address: appt.address ?? '',
      specialty: appt.specialty ?? '',
      notes: appt.notes ?? '',
      date: appt.date,
      time: appt.time,
      type: appt.type,
      travelMinutes: appt.travelMinutes ?? 20,
      travelCustom: '',
      meetingLink: appt.meetingLink ?? '',
      bringMedicines: appt.bringMedicines,
      followUpDays: appt.followUp?.days ?? null,
      attachments: appt.attachments,
    });
    setError('');
    setShowForm(true);
  }

  async function handlePickImage() {
    if (!user) return;
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) return;
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
    if (result.canceled || !result.assets[0]) return;

    setUploadingAttachment('image');
    try {
      const asset = result.assets[0];
      const name = asset.fileName || `photo-${Date.now()}.jpg`;
      const tempId = form.editingId ?? 'draft';
      const url = await uploadAppointmentAttachment(user.uid, tempId, asset.uri, name);
      setForm((f) => ({
        ...f,
        attachments: [...f.attachments, { id: Crypto.randomUUID(), name, url, kind: 'image' }],
      }));
    } catch {
      setError('Could not upload that image. Please try again.');
    } finally {
      setUploadingAttachment(null);
    }
  }

  async function handlePickDocument() {
    if (!user) return;
    const result = await DocumentPicker.getDocumentAsync({ type: 'application/pdf' });
    if (result.canceled || !result.assets[0]) return;

    setUploadingAttachment('pdf');
    try {
      const asset = result.assets[0];
      const tempId = form.editingId ?? 'draft';
      const url = await uploadAppointmentAttachment(user.uid, tempId, asset.uri, asset.name);
      setForm((f) => ({
        ...f,
        attachments: [...f.attachments, { id: Crypto.randomUUID(), name: asset.name, url, kind: 'pdf' }],
      }));
    } catch {
      setError('Could not upload that file. Please try again.');
    } finally {
      setUploadingAttachment(null);
    }
  }

  function removeAttachment(id: string) {
    setForm((f) => ({ ...f, attachments: f.attachments.filter((a) => a.id !== id) }));
  }

  async function handleSave() {
    if (!user) return;
    if (!form.doctorName.trim()) {
      setError("Please enter the doctor's name.");
      return;
    }
    if (form.type === 'in-person' && form.travelMinutes === -1 && !form.travelCustom.trim()) {
      setError('Please enter your travel time.');
      return;
    }

    const travelMinutes =
      form.type === 'in-person'
        ? form.travelMinutes === -1
          ? Number(form.travelCustom) || 30
          : form.travelMinutes
        : undefined;

    const followUp = form.followUpDays
      ? {
          days: form.followUpDays,
          label: FOLLOW_UP_OPTIONS.find((o) => o.days === form.followUpDays)?.label ?? 'Custom',
        }
      : undefined;

    setSaving(true);
    setError('');
    try {
      const payload = {
        doctorName: form.doctorName.trim(),
        hospital: form.hospital.trim() || undefined,
        address: form.type === 'in-person' ? form.address.trim() || undefined : undefined,
        specialty: form.specialty.trim() || undefined,
        notes: form.notes.trim() || undefined,
        date: form.date,
        time: form.time,
        type: form.type,
        travelMinutes,
        meetingLink: form.type === 'online' ? form.meetingLink.trim() || undefined : undefined,
        attachments: form.attachments,
        bringMedicines: form.bringMedicines,
        followUp,
      };

      if (form.editingId) {
        await edit(user.uid, form.editingId, payload);
      } else {
        await add(user.uid, { ...payload, status: 'upcoming' });
      }
      setShowForm(false);
      setForm(blankForm());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save this appointment.');
    } finally {
      setSaving(false);
    }
  }

  function handleDelete(id: string, doctorName: string) {
    if (!user) return;
    Alert.alert('Delete Appointment', `Remove your appointment with Dr. ${doctorName}? This cannot be undone.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => remove(user.uid, id) },
    ]);
  }

  function handleCancelAppointment(id: string, doctorName: string) {
    if (!user) return;
    Alert.alert('Cancel Appointment', `Cancel your appointment with Dr. ${doctorName}?`, [
      { text: 'No', style: 'cancel' },
      { text: 'Yes, Cancel', style: 'destructive', onPress: () => cancel(user.uid, id) },
    ]);
  }

  async function handleConfirmReschedule() {
    if (!user || !rescheduling || confirmingReschedule) return;
    setConfirmingReschedule(true);
    try {
      await reschedule(user.uid, rescheduling.id, rescheduleDate, rescheduleTime);
      setRescheduling(null);
    } finally {
      setConfirmingReschedule(false);
    }
  }

  return (
    <SafeAreaView className="flex-1 bg-canvas" edges={['left', 'right', 'bottom']}>
      <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView className="flex-1 px-5 pt-4" contentContainerClassName="pb-10" keyboardShouldPersistTaps="handled">
        <Text className="text-[26px] font-bold tracking-tight text-neutral-900">Appointments</Text>

        {!showForm && !rescheduling && (
          <View className="mt-5">
            <Button label="Add Appointment" icon={<CalendarPlus size={17} color="white" />} onPress={openAddForm} />
          </View>
        )}

        {rescheduling && (
          <Card className="mt-5 gap-4">
            <Text className="text-[16px] font-semibold text-neutral-900">
              Reschedule with Dr. {rescheduling.doctorName}
            </Text>
            <DateStepper label="New date" isoDate={rescheduleDate} onChange={setRescheduleDate} minIsoDate={toIsoDate(new Date())} />
            <TimeStepper label="New time" time={rescheduleTime} onChange={setRescheduleTime} />
            <View className="flex-row items-center gap-3">
              <View className="flex-1">
                <Button label="Cancel" variant="secondary" onPress={() => setRescheduling(null)} />
              </View>
              <View className="flex-1">
                <Button
                  label={confirmingReschedule ? 'Confirming...' : 'Confirm'}
                  loading={confirmingReschedule}
                  onPress={handleConfirmReschedule}
                />
              </View>
            </View>
          </Card>
        )}

        {showForm && (
          <Card className="mt-5 gap-4">
            <Text className="text-[16px] font-semibold text-neutral-900">
              {form.editingId ? 'Edit Appointment' : 'New Appointment'}
            </Text>

            <View className="flex-row items-center gap-2">
              <Pressable
                onPress={() => setForm((f) => ({ ...f, type: 'in-person' }))}
                className={`flex-1 items-center rounded-full py-2.5 ${
                  form.type === 'in-person' ? 'bg-ink' : 'border border-neutral-300 bg-white'
                }`}
              >
                <Text className={form.type === 'in-person' ? 'text-white' : 'text-neutral-900'}>In-person</Text>
              </Pressable>
              <Pressable
                onPress={() => setForm((f) => ({ ...f, type: 'online' }))}
                className={`flex-1 items-center rounded-full py-2.5 ${
                  form.type === 'online' ? 'bg-ink' : 'border border-neutral-300 bg-white'
                }`}
              >
                <Text className={form.type === 'online' ? 'text-white' : 'text-neutral-900'}>Online</Text>
              </Pressable>
            </View>

            <TextField label="Doctor's name" value={form.doctorName} onChangeText={(v) => setForm((f) => ({ ...f, doctorName: v }))} placeholder="e.g. Dr. Sharma" autoFocus />
            <TextField label="Speciality (optional)" value={form.specialty} onChangeText={(v) => setForm((f) => ({ ...f, specialty: v }))} placeholder="e.g. Cardiologist" />

            {form.type === 'in-person' ? (
              <>
                <TextField label="Hospital / Clinic (optional)" value={form.hospital} onChangeText={(v) => setForm((f) => ({ ...f, hospital: v }))} placeholder="e.g. City Hospital, Room 4" />
                <TextField label="Address (optional)" value={form.address} onChangeText={(v) => setForm((f) => ({ ...f, address: v }))} placeholder="e.g. 12 MG Road, Bengaluru" />
              </>
            ) : (
              <TextField
                label="Meeting link (optional)"
                value={form.meetingLink}
                onChangeText={(v) => setForm((f) => ({ ...f, meetingLink: v }))}
                placeholder="Zoom, Google Meet, Teams, or any URL"
                autoCapitalize="none"
              />
            )}

            <DateStepper label="Date" isoDate={form.date} onChange={(v) => setForm((f) => ({ ...f, date: v }))} minIsoDate={toIsoDate(new Date())} />
            <TimeStepper label="Time" time={form.time} onChange={(v) => setForm((f) => ({ ...f, time: v }))} />

            {form.type === 'in-person' && (
              <View>
                <Text className="mb-1.5 text-[13px] font-medium text-neutral-700">
                  How long does it usually take you to reach the clinic?
                </Text>
                <View className="flex-row flex-wrap items-center gap-2">
                  {TRAVEL_TIME_OPTIONS.map((minutes) => (
                    <Pressable
                      key={minutes}
                      onPress={() => setForm((f) => ({ ...f, travelMinutes: minutes }))}
                      className={`rounded-full border px-4 py-2 ${
                        form.travelMinutes === minutes ? 'border-ink bg-ink' : 'border-neutral-200 bg-white'
                      }`}
                    >
                      <Text className={form.travelMinutes === minutes ? 'text-white' : 'text-neutral-900'}>
                        {minutes} min
                      </Text>
                    </Pressable>
                  ))}
                  <Pressable
                    onPress={() => setForm((f) => ({ ...f, travelMinutes: -1 }))}
                    className={`rounded-full border px-4 py-2 ${
                      form.travelMinutes === -1 ? 'border-ink bg-ink' : 'border-neutral-200 bg-white'
                    }`}
                  >
                    <Text className={form.travelMinutes === -1 ? 'text-white' : 'text-neutral-900'}>Custom</Text>
                  </Pressable>
                </View>
                {form.travelMinutes === -1 && (
                  <View className="mt-2">
                    <TextField
                      value={form.travelCustom}
                      onChangeText={(v) => setForm((f) => ({ ...f, travelCustom: v.replace(/[^0-9]/g, '') }))}
                      placeholder="Minutes"
                      keyboardType="number-pad"
                    />
                  </View>
                )}
              </View>
            )}

            <Pressable
              onPress={() => setForm((f) => ({ ...f, bringMedicines: !f.bringMedicines }))}
              className="flex-row items-center gap-3"
            >
              <View
                className={`h-6 w-6 items-center justify-center rounded-md border-2 ${
                  form.bringMedicines ? 'border-ink bg-ink' : 'border-neutral-300 bg-white'
                }`}
              >
                {form.bringMedicines && <Text className="text-xs text-white">✓</Text>}
              </View>
              <Text className="text-[15px] text-neutral-700">Bring today&apos;s medicines</Text>
            </Pressable>

            <View>
              <Text className="mb-1.5 text-[13px] font-medium text-neutral-700">Schedule follow-up (optional)</Text>
              <View className="flex-row flex-wrap items-center gap-2">
                {FOLLOW_UP_OPTIONS.map((option) => (
                  <Pressable
                    key={option.days}
                    onPress={() =>
                      setForm((f) => ({ ...f, followUpDays: f.followUpDays === option.days ? null : option.days }))
                    }
                    className={`rounded-full border px-4 py-2 ${
                      form.followUpDays === option.days ? 'border-ink bg-ink' : 'border-neutral-200 bg-white'
                    }`}
                  >
                    <Text className={form.followUpDays === option.days ? 'text-white' : 'text-neutral-900'}>
                      {option.label}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>

            <TextField label="Notes (optional)" value={form.notes} onChangeText={(v) => setForm((f) => ({ ...f, notes: v }))} placeholder="e.g. Bring blood test results" />

            <View>
              <Text className="mb-1.5 text-[13px] font-medium text-neutral-700">Attachments (optional)</Text>
              <View className="gap-2">
                {form.attachments.map((att) => (
                  <View key={att.id} className="flex-row items-center gap-2 rounded-xl bg-neutral-50 px-3 py-2.5">
                    {att.kind === 'pdf' ? <FileText size={16} color="#737373" /> : <ImageIcon size={16} color="#737373" />}
                    <Text className="flex-1 text-[13px] text-neutral-700" numberOfLines={1}>{att.name}</Text>
                    <Pressable
                      onPress={() => removeAttachment(att.id)}
                      hitSlop={8}
                      accessibilityLabel={`Remove ${att.name}`}
                      accessibilityRole="button"
                    >
                      <X size={15} color="#a3a3a3" />
                    </Pressable>
                  </View>
                ))}
              </View>
              <View className="mt-2 flex-row items-center gap-2">
                <View className="flex-1">
                  <Button
                    label="Add Photo"
                    variant="secondary"
                    size="md"
                    loading={uploadingAttachment === 'image'}
                    icon={<ImageIcon size={15} color="#171717" />}
                    onPress={handlePickImage}
                  />
                </View>
                <View className="flex-1">
                  <Button
                    label="Add PDF"
                    variant="secondary"
                    size="md"
                    loading={uploadingAttachment === 'pdf'}
                    icon={<Paperclip size={15} color="#171717" />}
                    onPress={handlePickDocument}
                  />
                </View>
              </View>
            </View>

            {error ? <ErrorBanner message={error} /> : null}

            <View className="flex-row items-center gap-3">
              <View className="flex-1">
                <Button
                  label="Cancel"
                  variant="secondary"
                  onPress={() => {
                    setShowForm(false);
                    setForm(blankForm());
                  }}
                />
              </View>
              <View className="flex-1">
                <Button label={saving ? 'Saving...' : 'Save'} loading={saving} onPress={handleSave} />
              </View>
            </View>
          </Card>
        )}

        <View className="mt-6 gap-3">
          {appointments.length === 0 && !showForm ? (
            <EmptyState
              icon={CalendarX}
              title="No appointments yet"
              message="Add a doctor's appointment to get reminders before it's time to go."
            />
          ) : (
            appointments.map((appt, index) => {
              const statusStyle = STATUS_STYLES[appt.status];
              return (
                <FadeIn key={appt.id} index={index}>
                  <Card className="gap-3">
                    <View className="flex-row items-start gap-3">
                      <View className="h-11 w-11 items-center justify-center rounded-full bg-neutral-100">
                        {appt.type === 'online' ? (
                          <Video size={19} color="#171717" />
                        ) : (
                          <Stethoscope size={19} color="#171717" />
                        )}
                      </View>
                      <View className="flex-1">
                        <View className="flex-row items-center gap-2">
                          <Text className="text-[16px] font-semibold text-neutral-900">Dr. {appt.doctorName}</Text>
                          <View className={`rounded-full px-2 py-0.5 ${statusStyle.bg}`}>
                            <Text className={`text-[11px] font-semibold ${statusStyle.text}`}>{statusStyle.label}</Text>
                          </View>
                        </View>
                        {appt.specialty ? <Text className="text-[13px] text-neutral-500">{appt.specialty}</Text> : null}
                        <Text className="mt-1.5 text-[14px] text-neutral-700">
                          {formatFriendlyDate(appt.date)} · {formatFriendlyTime(appt.time)}
                        </Text>
                        {appt.type === 'in-person' && appt.hospital ? (
                          <View className="mt-1 flex-row items-center gap-1">
                            <MapPin size={12} color="#a3a3a3" />
                            <Text className="text-[13px] text-neutral-500">{appt.hospital}</Text>
                          </View>
                        ) : null}
                        {appt.type === 'in-person' && (appt.address || appt.hospital) ? (
                          <Pressable
                            onPress={() => {
                              const query = encodeURIComponent(appt.address || appt.hospital || '');
                              Linking.openURL(`https://maps.google.com/?q=${query}`);
                            }}
                            className="mt-1.5 flex-row items-center gap-1"
                          >
                            <Navigation size={12} color="#2563eb" />
                            <Text className="text-[13px] text-blue-600">Open Navigation</Text>
                          </Pressable>
                        ) : null}
                        {appt.type === 'online' && appt.meetingLink ? (
                          <Pressable
                            onPress={() => Linking.openURL(appt.meetingLink!)}
                            className="mt-1 flex-row items-center gap-1"
                          >
                            <Link2 size={12} color="#2563eb" />
                            <Text className="text-[13px] text-blue-600">Join link</Text>
                          </Pressable>
                        ) : null}
                        {appt.notes ? <Text className="mt-1.5 text-[13px] text-neutral-500">{appt.notes}</Text> : null}
                        {appt.attachments.length > 0 ? (
                          <Text className="mt-1.5 text-[12px] text-neutral-400">
                            {appt.attachments.length} attachment{appt.attachments.length === 1 ? '' : 's'}
                          </Text>
                        ) : null}
                      </View>
                    </View>

                    {appt.status === 'upcoming' && (
                      <View className="flex-row items-center gap-2 border-t border-neutral-100 pt-3">
                        <Pressable onPress={() => openEditForm(appt)} className="flex-row items-center gap-1 px-2 py-1">
                          <Pencil size={13} color="#737373" />
                          <Text className="text-[12.5px] font-medium text-neutral-600">Edit</Text>
                        </Pressable>
                        <Pressable
                          onPress={() => {
                            setRescheduling(appt);
                            setRescheduleDate(appt.date);
                            setRescheduleTime(appt.time);
                          }}
                          className="flex-row items-center gap-1 px-2 py-1"
                        >
                          <RotateCcw size={13} color="#737373" />
                          <Text className="text-[12.5px] font-medium text-neutral-600">Reschedule</Text>
                        </Pressable>
                        <Pressable
                          onPress={() => handleCancelAppointment(appt.id, appt.doctorName)}
                          className="flex-row items-center gap-1 px-2 py-1"
                        >
                          <X size={13} color="#b45309" />
                          <Text className="text-[12.5px] font-medium text-amber-700">Cancel</Text>
                        </Pressable>
                        <View className="flex-1" />
                        <Pressable
                          onPress={() => handleDelete(appt.id, appt.doctorName)}
                          hitSlop={8}
                          accessibilityLabel={`Delete appointment with Dr. ${appt.doctorName}`}
                          accessibilityRole="button"
                          className="h-8 w-8 items-center justify-center rounded-full active:bg-neutral-100"
                        >
                          <Trash2 size={16} color="#a3a3a3" />
                        </Pressable>
                      </View>
                    )}
                  </Card>
                </FadeIn>
              );
            })
          )}
        </View>
      </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
