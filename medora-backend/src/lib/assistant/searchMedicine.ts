import "server-only";

import { searchMedicines, type MedicineRecord } from "@/lib/drugDatabase/lookup";

export interface RetrievedMedicine {
  id: string;
  name: string;
  manufacturer: string;
  generic: string[];
  strengths: string[];
  packSize: string;
  discontinued: boolean;
}

function convert(record: MedicineRecord): RetrievedMedicine {
  return {
    id: record.id,
    name: record.name,
    manufacturer: record.manufacturer,
    generic: record.generic,
    strengths: record.strengths,
    packSize: record.packSize,
    discontinued: record.discontinued,
  };
}

export async function retrieveRelevantMedicines(
  question: string,
  limit = 3
): Promise<RetrievedMedicine[]> {
  const medicines = searchMedicines(question, limit);

  return medicines.map(convert);
}