import "server-only";

import path from "path";
import { createScheduler, createWorker, PSM, type Scheduler, type Worker } from "tesseract.js";

/**
 * Reusable Tesseract worker pool.
 *
 * The single biggest OCR latency bug in the previous implementation was
 * creating a brand-new Tesseract worker (spawn a worker thread, load the
 * language model from disk, initialize the WASM engine) on every single
 * request, then throwing it away. That setup alone measured ~400-600ms
 * per request in profiling — pure overhead, unrelated to the actual
 * image, paid again and again for every scan.
 *
 * This module creates a small, fixed-size pool of workers ONCE per
 * warm server/function instance and keeps them alive for that
 * instance's lifetime (memoized module-level singleton — safe in a
 * serverless deployment too: a cold start simply rebuilds it once,
 * and any warm invocation that reuses the same instance reuses the
 * same pool). Requests are distributed across the pool via
 * tesseract.js's built-in Scheduler, which queues jobs when all
 * workers are busy rather than spawning new ones — so concurrent
 * scans are handled correctly without paying worker-creation cost per
 * request.
 *
 * warmUp() is exposed via GET /api/warmup (see that route's own doc
 * comment for why a Next.js instrumentation.ts hook was tried first
 * and abandoned) so a deploy process/health check can pay the ~1-2s
 * pool-creation cost once up front rather than a real user's first
 * scan paying it inline.
 */

const LANG_PATH = path.join(
  process.cwd(),
  "node_modules/@tesseract.js-data/eng/4.0.0_best_int"
);

// Two workers comfortably covers a single mobile client scanning one
// prescription at a time, with headroom for one overlapping request
// (e.g. a retry, or a second device on the same account) without
// unbounded memory growth from a larger pool. Configurable for
// deployments with heavier concurrent load.
const POOL_SIZE = Number(process.env.OCR_WORKER_POOL_SIZE) || 2;

let schedulerPromise: Promise<Scheduler> | null = null;

async function createPreparedWorker(): Promise<Worker> {
  const worker = await createWorker("eng", 1, { langPath: LANG_PATH });
  // Printed prescriptions are short lines/columns, not paragraphs.
  await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });
  return worker;
}

async function buildScheduler(): Promise<Scheduler> {
  const scheduler = createScheduler();
  const workers = await Promise.all(
    Array.from({ length: POOL_SIZE }, () => createPreparedWorker())
  );
  for (const worker of workers) scheduler.addWorker(worker);
  return scheduler;
}

/** Lazily builds the pool on first use, memoizing the in-flight promise so concurrent first-requests share one build rather than racing to create two pools. */
function getScheduler(): Promise<Scheduler> {
  if (!schedulerPromise) schedulerPromise = buildScheduler();
  return schedulerPromise;
}

/** Forces the pool to build now rather than on first request. See instrumentation.ts. */
export function warmUp(): Promise<Scheduler> {
  return getScheduler();
}

export async function recognizeText(image: Buffer): Promise<string> {
  const scheduler = await getScheduler();
  const {
    data: { text },
  } = await scheduler.addJob("recognize", image);
  return text;
}
