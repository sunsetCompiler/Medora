import { NextResponse } from "next/server";
import { warmUp as warmUpOcrPool } from "@/lib/ocr/workerPool";
import { warmUp as warmUpMedicineDatabase } from "@/lib/drugDatabase/lookup";

export const runtime = "nodejs";

/**
 * GET /api/warmup
 *
 * Forces the two genuinely expensive one-time setup costs in the OCR
 * pipeline — building the Tesseract worker pool and parsing +
 * bigram-indexing the ~250k-row medicine database — to happen now,
 * rather than lazily on whichever real user's request happens to be
 * first. Both are memoized module-level singletons regardless (see
 * lib/ocr/workerPool.ts and lib/drugDatabase/lookup.ts), so calling
 * this is optional — the app works correctly without it — but hitting
 * it once right after a deploy or process restart is what keeps a
 * real user from ever being the one to pay that cost.
 *
 * A Next.js instrumentation.ts hook (which runs automatically at server
 * boot) was tried here first, but this project's Next 15 build tries to
 * compile instrumentation.ts for the edge runtime too, and choked on
 * the Node-only APIs both warmUp() functions need (tesseract.js, fs) —
 * a genuine bundler limitation, not a runtime guard that could be
 * worked around cleanly. A plain Node-runtime API route sidesteps that
 * entirely: wire this into your deploy process (a post-deploy curl, a
 * platform's health/readiness check, a startup probe) to get the same
 * effect.
 */
export async function GET() {
  const start = performance.now();

  const [ocr, medicineDatabase] = await Promise.allSettled([
    warmUpOcrPool(),
    Promise.resolve().then(() => warmUpMedicineDatabase()),
  ]);

  return NextResponse.json({
    ok: ocr.status === "fulfilled" && medicineDatabase.status === "fulfilled",
    ocrPool: ocr.status,
    medicineDatabase: medicineDatabase.status,
    tookMs: Math.round(performance.now() - start),
  });
}
