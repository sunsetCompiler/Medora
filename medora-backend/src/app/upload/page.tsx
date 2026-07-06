"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { extractText } from "@/lib/ocr";
import {
  extractMedicineLines,
  matchMedicineLines,
} from "@/lib/ocr/findMedicines";
import { createThumbnail } from "@/lib/ocr/createThumbnail";
import { generateSchedule } from "@/lib/scheduling/generateSchedule";
import { buildSafetySummary } from "@/lib/scheduling/safetySummary";
import { savePrescriptionRecord } from "@/services/prescriptionHistory";

import { getUser } from "@/services/storage";
import { saveReviewMedicines, ReviewMedicine } from "@/services/reviewStorage";

import ProcessingOverlay from "@/components/upload/ProcessingOverlay";

import {
  Upload,
  Camera,
  ImageIcon,
  ArrowLeft,
} from "lucide-react";

export default function UploadPage() {
  const router = useRouter();

  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);

  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string>("");

  const [processingStep, setProcessingStep] = useState<
    "ocr" | "extracting" | "matching" | null
  >(null);

  const [error, setError] = useState("");

  function handleFile(selected: File | null) {
    if (!selected) return;

    setFile(selected);
    setError("");
    setPreview(URL.createObjectURL(selected));
  }

  async function handleReadPrescription() {
    if (!file) return;

    if (!getUser()) {
      router.replace("/login");
      return;
    }

    setError("");

    try {
      setProcessingStep("ocr");

      const text = await extractText(file);

      setProcessingStep("extracting");

      const { lines, meta } = await extractMedicineLines(text);

      setProcessingStep("matching");

      const detected = await matchMedicineLines(lines);

      if (!detected.length) {
        setError(
          "We couldn't confidently detect any medicines in this photo. Try a clearer, well-lit shot of a printed prescription."
        );
        return;
      }

      const reviewMedicines: ReviewMedicine[] = detected.map(
        (item) => ({
          id: crypto.randomUUID(),

          confidence: item.confidence,
          reason: item.reason,

          medicine: {
            id: item.medicine.id,
            name: item.medicine.name,
            manufacturer: item.medicine.manufacturer,
            generic: item.medicine.generic,
          },

          dosage: item.dosage ?? "",
          frequency: item.frequency ?? "Once daily",
          duration: item.duration,
          instructions: item.instructions ?? "",
        })
      );

      saveReviewMedicines(reviewMedicines);

      // Store this upload in prescription history, independent of
      // whether the user goes on to confirm the import — this
      // reflects what was actually scanned, before any manual edits.
      const scheduleResult = generateSchedule(
        detected.map((item) => ({
          id: item.medicine.id,
          name: item.medicine.name,
          generic: item.medicine.generic,
          frequency: item.frequency ?? "Once daily",
          instructions: item.instructions ?? "",
        }))
      );

      let thumbnailDataUrl: string | undefined;
      try {
        thumbnailDataUrl = await createThumbnail(file);
      } catch {
        // Thumbnail generation is a nice-to-have, not worth blocking
        // the upload flow over.
      }

      savePrescriptionRecord({
        thumbnailDataUrl,
        ocrText: text,
        doctorName: meta.doctorName,
        clinicName: meta.clinicName,
        diagnosis: meta.diagnosis,
        medicines: detected.map((item) => ({
          name: item.medicine.name,
          manufacturer: item.medicine.manufacturer,
          generic: item.medicine.generic,
          dosage: item.dosage ?? "",
          frequency: item.frequency ?? "Once daily",
          duration: item.duration,
          instructions: item.instructions ?? "",
          confidence: item.confidence,
          reason: item.reason,
        })),
        safetySummary: buildSafetySummary(detected.length, scheduleResult.interactions),
        schedule: scheduleResult.schedule,
      });

      router.push("/workspace/review");
    } catch (err) {
      console.error(err);

      setError(
        "Something went wrong while reading your prescription."
      );
    } finally {
      setProcessingStep(null);
    }
  }

  return (
    <main className="min-h-screen bg-[#F5F5F3]">
      <div className="mx-auto max-w-3xl px-6 py-10">

        <Link
          href="/dashboard"
          className="mb-10 flex w-fit items-center gap-2 rounded-full border border-neutral-300 bg-white px-5 py-3 text-sm font-medium hover:bg-neutral-100"
        >
          <ArrowLeft size={18} />
          Back
        </Link>

        <p className="text-sm uppercase tracking-[0.35em] text-neutral-500">
          ADD PRESCRIPTION
        </p>

        <h1 className="mt-4 text-5xl font-semibold tracking-tight">
          Scan your prescription
        </h1>

        <p className="mt-4 max-w-xl text-lg leading-8 text-neutral-600">
          Take a photo of a printed prescription or upload
          an existing image. Medora will automatically
          detect medicines and prepare them for review.
        </p>

        <div className="mt-12 rounded-[36px] border-2 border-dashed border-neutral-300 bg-white p-16 text-center">

          <Upload
            size={60}
            className="mx-auto text-neutral-500"
          />

          <h2 className="mt-8 text-3xl font-semibold">
            Scan Prescription
          </h2>

          <p className="mt-3 text-neutral-500">
            Use your camera or upload an image.
          </p>

          <div className="mt-10 flex flex-wrap justify-center gap-4">

            <button
              onClick={() => cameraInputRef.current?.click()}
              className="flex items-center gap-3 rounded-full bg-neutral-900 px-8 py-4 font-medium text-white transition hover:scale-105"
            >
              <Camera size={20} />
              Open Camera
            </button>

            <button
              onClick={() => galleryInputRef.current?.click()}
              className="flex items-center gap-3 rounded-full border border-neutral-300 bg-white px-8 py-4 font-medium transition hover:bg-neutral-100"
            >
              <ImageIcon size={20} />
              Choose File
            </button>

          </div>

          <input
            ref={cameraInputRef}
            hidden
            type="file"
            accept="image/*"
            capture="environment"
            onChange={(e) =>
              handleFile(e.target.files?.[0] ?? null)
            }
          />

          <input
            ref={galleryInputRef}
            hidden
            type="file"
            accept="image/*"
            onChange={(e) =>
              handleFile(e.target.files?.[0] ?? null)
            }
          />

          <p className="mt-10 text-sm text-neutral-500">
            Supports JPG • JPEG • PNG
          </p>

        </div>

        {file && (
          <div className="mt-8 rounded-3xl bg-white p-8 shadow">

            <p className="text-sm uppercase tracking-[0.3em] text-neutral-500">
              Selected Image
            </p>

            {preview && (
              <img
                src={preview}
                alt="Selected prescription"
                className="mt-4 max-h-64 w-full rounded-2xl object-contain"
              />
            )}

            <h2 className="mt-4 text-2xl font-semibold">
              {file.name}
            </h2>

            <p className="mt-2 text-neutral-500">
              {(file.size / 1024 / 1024).toFixed(2)} MB
            </p>

            <button
              disabled={processingStep !== null}
              onClick={handleReadPrescription}
              className="mt-8 rounded-full bg-neutral-900 px-8 py-4 font-medium text-white transition hover:scale-105 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {processingStep
                ? "Reading Prescription..."
                : "Read Prescription"}
            </button>

            {error && (
              <p className="mt-6 text-red-600">
                {error}
              </p>
            )}

          </div>
        )}

      </div>

      {processingStep && (
        <ProcessingOverlay step={processingStep} />
      )}

    </main>
  );
}
