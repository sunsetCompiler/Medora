import { searchMedicines } from "@/lib/drugDatabase/lookup";

export interface RetrievedMedicine {
  name: string;
  manufacturer: string;
  generic: string[];
  strengths: string[];
  packSize: string;
  discontinued: boolean;
}

export function retrieveMedicine(question: string): RetrievedMedicine | null {
  const results = searchMedicines(question, 3);

  if (!results.length) {
    return null;
  }

  const medicine = results[0];

  return {
    name: medicine.name,
    manufacturer: medicine.manufacturer,
    generic: medicine.generic,
    strengths: medicine.strengths,
    packSize: medicine.packSize,
    discontinued: medicine.discontinued,
  };
}