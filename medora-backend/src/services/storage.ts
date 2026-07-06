export interface UserData {
  name: string;
  email: string;
}

export interface Medication {
  id: string;
  name: string;
  generic: string[];
  manufacturer: string;
  dosage: string;
  frequency: string;
  duration?: string;
  instructions: string;
  completed: boolean;
}

const USER_KEY = "medora-user";
const MEDICATION_KEY = "medora-medications";

export function getUser(): UserData | null {
  if (typeof window === "undefined") return null;

  const raw = localStorage.getItem(USER_KEY);

  if (!raw) return null;

  return JSON.parse(raw);
}

export function saveUser(user: UserData) {
  localStorage.setItem(
    USER_KEY,
    JSON.stringify(user)
  );
}

export function logout() {
  localStorage.removeItem(USER_KEY);
  localStorage.removeItem(MEDICATION_KEY);
  localStorage.removeItem("medora-review");
}

export function getMedications(): Medication[] {
  if (typeof window === "undefined") return [];

  const raw = localStorage.getItem(
    MEDICATION_KEY
  );

  if (!raw) return [];

  return JSON.parse(raw);
}

export function saveMedications(
  meds: Medication[]
) {
  localStorage.setItem(
    MEDICATION_KEY,
    JSON.stringify(meds)
  );
}

export function addMedication(
  medication: Medication
) {
  const meds = getMedications();

  meds.push(medication);

  saveMedications(meds);
}

export function deleteMedication(id: string) {
  const meds = getMedications().filter(
    (m) => m.id !== id
  );

  saveMedications(meds);
}

export function updateMedication(
  medication: Medication
) {
  const meds = getMedications().map((m) =>
    m.id === medication.id ? medication : m
  );

  saveMedications(meds);
}

export function toggleMedication(
  id: string
) {
  const meds = getMedications().map((m) =>
    m.id === id
      ? {
          ...m,
          completed: !m.completed,
        }
      : m
  );

  saveMedications(meds);
}