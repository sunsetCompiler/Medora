import { create } from "zustand";
import * as Crypto from "expo-crypto";
import {
  getAppointments,
  addAppointment,
  updateAppointment,
  deleteAppointment,
  type Appointment,
} from "@/lib/firebase/firestore";
import {
  scheduleAppointmentReminders,
  removeAppointmentReminders,
} from "@/lib/notifications/appointment-reminders";

interface AppointmentState {
  appointments: Appointment[];
  isLoading: boolean;
  load: (uid: string) => Promise<void>;
  add: (uid: string, appointment: Omit<Appointment, "id">) => Promise<Appointment>;
  edit: (uid: string, appointmentId: string, changes: Partial<Appointment>) => Promise<void>;
  remove: (uid: string, appointmentId: string) => Promise<void>;
  cancel: (uid: string, appointmentId: string) => Promise<void>;
  reschedule: (uid: string, appointmentId: string, date: string, time: string) => Promise<void>;
  markAttendance: (uid: string, appointmentId: string, attended: boolean) => Promise<void>;
  clear: () => void;
}

function sortByDateTime(appointments: Appointment[]): Appointment[] {
  return [...appointments].sort((a, b) =>
    `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`)
  );
}

function addDays(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate()
  ).padStart(2, "0")}`;
}

/** The one place appointments are read/written from — Dashboard's "upcoming appointment" card and the appointments screen both read from this same store. */
export const useAppointmentStore = create<AppointmentState>((set, get) => ({
  appointments: [],
  isLoading: false,

  async load(uid) {
    set({ isLoading: true });
    try {
      const appointments = await getAppointments(uid);
      set({ appointments: sortByDateTime(appointments) });
      // Proactively (re)confirm reminders for every upcoming appointment on
      // every load — scheduleAppointmentReminders is idempotent (deterministic
      // per-appointment notification ids, cancel-then-reschedule internally),
      // so this is safe to run unconditionally. This is what makes appointment
      // reminders self-healing: if anything ever wiped them (see the fix in
      // lib/notifications/schedule-reminders.ts), the next load restores them
      // without the user needing to manually re-open and re-save each one.
      await Promise.all(
        appointments
          .filter((a) => a.status === "upcoming")
          .map((a) => scheduleAppointmentReminders(a).catch(() => {}))
      );
    } finally {
      set({ isLoading: false });
    }
  },

  async add(uid, appointment) {
    const full: Appointment = { ...appointment, id: Crypto.randomUUID() };
    await addAppointment(uid, full);
    set((state) => ({ appointments: sortByDateTime([...state.appointments, full]) }));
    await scheduleAppointmentReminders(full).catch(() => {});
    return full;
  },

  async edit(uid, appointmentId, changes) {
    await updateAppointment(uid, appointmentId, changes);
    let updated: Appointment | undefined;
    set((state) => ({
      appointments: sortByDateTime(
        state.appointments.map((a) => {
          if (a.id !== appointmentId) return a;
          updated = { ...a, ...changes };
          return updated;
        })
      ),
    }));
    if (updated) await scheduleAppointmentReminders(updated).catch(() => {});
  },

  async remove(uid, appointmentId) {
    await deleteAppointment(uid, appointmentId);
    set((state) => ({
      appointments: state.appointments.filter((a) => a.id !== appointmentId),
    }));
    await removeAppointmentReminders(appointmentId).catch(() => {});
  },

  async cancel(uid, appointmentId) {
    await get().edit(uid, appointmentId, { status: "cancelled" });
    // Reminders for a cancelled appointment should never fire.
    await removeAppointmentReminders(appointmentId).catch(() => {});
  },

  async reschedule(uid, appointmentId, date, time) {
    await get().edit(uid, appointmentId, { date, time, status: "upcoming", attendancePrompted: false });
  },

  async markAttendance(uid, appointmentId, attended) {
    const appointment = get().appointments.find((a) => a.id === appointmentId);
    await get().edit(uid, appointmentId, {
      status: attended ? "completed" : "missed",
      attendancePrompted: true,
    });

    // Attended, and a follow-up interval was requested: automatically
    // create the next appointment, carrying doctor/hospital/specialty
    // forward — this only happens once, right when attendance is
    // confirmed, never speculatively.
    if (attended && appointment?.followUp) {
      const nextDate = addDays(appointment.date, appointment.followUp.days);
      await get().add(uid, {
        doctorName: appointment.doctorName,
        hospital: appointment.hospital,
        specialty: appointment.specialty,
        date: nextDate,
        time: appointment.time,
        type: appointment.type,
        travelMinutes: appointment.travelMinutes,
        meetingLink: appointment.meetingLink,
        attachments: [],
        bringMedicines: appointment.bringMedicines,
        status: "upcoming",
      });
    }
  },

  clear() {
    set({ appointments: [], isLoading: false });
  },
}));

/** The single soonest upcoming appointment (today or later, status still "upcoming"), for the Dashboard card. */
export function getNextUpcomingAppointment(appointments: Appointment[]): Appointment | undefined {
  const now = new Date();
  const nowKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
    now.getDate()
  ).padStart(2, "0")}T${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;

  return sortByDateTime(appointments.filter((a) => a.status === "upcoming")).find(
    (a) => `${a.date}T${a.time}` >= nowKey
  );
}

/** Appointments whose date+time has passed but are still marked "upcoming" — these are what triggers the "Did you attend?" prompt. */
export function getUnconfirmedPastAppointments(appointments: Appointment[]): Appointment[] {
  const now = new Date();
  const nowKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
    now.getDate()
  ).padStart(2, "0")}T${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;

  return appointments.filter(
    (a) => a.status === "upcoming" && !a.attendancePrompted && `${a.date}T${a.time}` < nowKey
  );
}
