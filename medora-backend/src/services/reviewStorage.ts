import { Medication } from "./storage";

export interface ReviewMedicine {
  id: string;
  confidence: number;
  reason: string;

  medicine: {
    id: string;
    name: string;
    manufacturer: string;
    generic: string[];
  };

  dosage: string;
  frequency: string;
  duration?: string;
  instructions: string;
}

const REVIEW_KEY = "medora-review";

export function saveReviewMedicines(
  medicines: ReviewMedicine[]
) {
  if (typeof window === "undefined") return;

  localStorage.setItem(
    REVIEW_KEY,
    JSON.stringify(medicines)
  );
}

export function getReviewMedicines(): ReviewMedicine[] {
  if (typeof window === "undefined") {
    return [];
  }

  const data = localStorage.getItem(REVIEW_KEY);

  if (!data) return [];

  try {
    return JSON.parse(data);
  } catch {
    return [];
  }
}

export function clearReviewMedicines() {
  if (typeof window === "undefined") return;

  localStorage.removeItem(REVIEW_KEY);
}

export function reviewToMedication(
  review: ReviewMedicine
): Medication {
  return {
    id: crypto.randomUUID(),

    name: review.medicine.name,

    manufacturer: review.medicine.manufacturer,

    generic: review.medicine.generic,

    dosage: review.dosage,

    frequency: review.frequency,

    duration: review.duration,

    instructions: review.instructions,

    completed: false,
  };
}
