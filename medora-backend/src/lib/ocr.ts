"use client";

import { createWorker, PSM } from "tesseract.js";
import { preprocessImage } from "@/lib/ocr/preprocessImage";

/**
 * Runs entirely in the browser: preprocessing (canvas) + Tesseract.js
 * (WASM). No server round-trip, no paid API — stays local and free.
 *
 * If PaddleOCR is desired later, it currently requires a Python
 * runtime (paddleocr / paddlepaddle) and doesn't have a mature
 * browser/WASM build, so it would need its own microservice rather
 * than running client-side like this. Tesseract.js + the preprocessing
 * pipeline below is the practical "local and free" option for a
 * Next.js app today.
 */
export async function extractText(file: File): Promise<string> {
  const preprocessed = await preprocessImage(file);

  const worker = await createWorker("eng");

  try {
    await worker.setParameters({
      // Printed prescriptions are usually a block of short lines, not
      // free-flowing paragraphs — PSM.SPARSE_TEXT handles isolated
      // lines/columns noticeably better than the default "auto" mode.
      tessedit_pageseg_mode: PSM.SPARSE_TEXT,
    });

    const {
      data: { text },
    } = await worker.recognize(preprocessed);

    return text;
  } finally {
    await worker.terminate();
  }
}
