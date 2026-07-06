export interface ExtractedMedicineLine {
  name: string;
  dosage?: string;
  strength?: string;
  frequency?: string;
  duration?: string;
  instructions?: string;
  /** 0..1, how confident the extractor is that this line is real and correctly read */
  confidence: number;
}

/** Prescription-level metadata, only populated when the AI path is used and the info is present. */
export interface ExtractedPrescriptionMeta {
  doctorName?: string;
  clinicName?: string;
  diagnosis?: string;
}
