import "server-only";

import path from "path";
import { createScheduler, createWorker, PSM, type Scheduler, type Worker } from "tesseract.js";
import { recognizeTextInProcess, warmUpInProcess } from "./inProcessEngine";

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
 *
 * WHY the process-level guards below exist: tesseract.js v5 wires
 * worker failures via `worker.onerror = fn` — a browser-style property
 * that Node's worker_threads.Worker ignores (see createWorker.js and
 * src/worker/node/spawnWorker.js in the package). The consequence is
 * that ANY worker failure — a spawn error, a file missing from a
 * serverless function's deployed bundle, a WASM core that fails to
 * instantiate in a sandbox — surfaces as an unhandled 'error' event on
 * the Worker, which Node escalates into a crash of the WHOLE process.
 * On Netlify (and other serverless hosts) that process crash is what
 * comes back to the client as HTTP 502 with the generic
 * `{"errorType":"Error"}` body and zero diagnostics — and it also
 * silently aborts whatever pool build or recognize job was in flight.
 * The guards in this module turn those failures into ordinary rejected
 * promises so the API routes can return a proper error instead of the
 * function process dying mid-request — and, when the pool can't build
 * on a host at all, recognizeText() transparently retries the same image
 * through the in-process engine (lib/ocr/inProcessEngine.ts, same free
 * Tesseract stack, no worker threads) so scanning keeps working.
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

// Building the pool (spawn worker threads, load the WASM core, read +
// gunzip the language model) is the single most expensive one-time
// step in the OCR pipeline. If it cannot complete within this budget —
// e.g. a cold serverless instance where the sandbox is slow, or a
// worker that hangs instead of failing loudly — the request should
// give up on the pool and switch to the in-process engine (same free
// Tesseract stack, no worker threads) rather than hang until the host
// kills the function. 6s leaves enough headroom for a real cold-start
// build (~1-2s locally) while still fitting comfortably inside a 10s
// function budget together with an in-process recognition retry.
// Configurable per deployment.
const POOL_BUILD_TIMEOUT_MS = Number(process.env.OCR_POOL_BUILD_TIMEOUT_MS) || 6000;

// Upper bound on a single recognize() job. A healthy recognize of a
// preprocessed prescription photo takes a few hundred ms; anything
// taking this long is a stuck worker, and the route should fall back
// rather than burn the whole function budget on it.
const RECOGNIZE_TIMEOUT_MS = Number(process.env.OCR_RECOGNIZE_TIMEOUT_MS) || 8000;

let schedulerPromise: Promise<Scheduler> | null = null;

// Some serverless sandboxes cannot spawn/keep worker threads at all (the
// Netlify failure mode this module was hardened against). When a pool
// build fails we stop trying the pool for this instance's lifetime and
// run OCR through the in-process engine instead (lib/ocr/inProcessEngine.ts)
// — the same free Tesseract stack, no worker threads. Once switched, all
// subsequent requests on this warm instance use the in-process engine
// directly, so the pool failure cost is paid once, not per request.
let useInProcessEngine = false;

function switchToInProcess(reason: unknown): void {
  if (useInProcessEngine) return;
  useInProcessEngine = true;
  console.error(
    "[medora] Tesseract worker pool unavailable on this host; switching to the in-process engine for this instance:",
    reason instanceof Error ? reason.message : reason
  );
  // Start the engine's one-time setup now so this request (and the next)
  // doesn't pay its init cost twice.
  warmUpInProcess().catch(() => undefined);
}

/**
 * Bounds `promise` to `ms`. If the promise settles first its result is
 * returned; otherwise the returned promise rejects with a clear error
 * (the underlying promise keeps running — for a pool build that is
 * deliberate: the memoized build continues in the background so a
 * later request can still pick up the finished pool).
 */
function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Runs `fn` with a temporary process-level guard installed. Any
 * uncaught exception or unhandled rejection that fires while `fn` is
 * in flight rejects the returned promise instead of crashing the
 * process (see the module doc comment for why tesseract.js produces
 * exactly those). The listeners are removed as soon as the promise
 * settles, so ordinary request handling is never affected.
 */
async function withProcessGuard<T>(fn: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const cleanup = () => {
      process.removeListener("uncaughtException", onUncaught);
      process.removeListener("unhandledRejection", onUnhandled);
    };
    const onUncaught = (err: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    };
    const onUnhandled = (reason: unknown) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(reason instanceof Error ? reason : new Error(String(reason)));
    };
    process.on("uncaughtException", onUncaught);
    process.on("unhandledRejection", onUnhandled);

    fn().then(
      (value) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(value);
      },
      (err) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(err);
      }
    );
  });
}

async function createPreparedWorker(): Promise<Worker> {
  // `errorHandler` is the one hook tesseract.js v5 offers that is wired
  // correctly for Node (createWorker.js calls it on job rejection
  // instead of `throw Error(...)` — the throw is what would otherwise
  // escape the message handler and crash the process). Supplying it
  // ensures a failed load/initialize inside the worker thread rejects
  // the createWorker() promise cleanly.
  const worker = await createWorker("eng", 1, {
    langPath: LANG_PATH,
    errorHandler: (err: unknown) => {
      console.error("[medora] Tesseract worker job failed:", err instanceof Error ? err.message : err);
    },
  });
  // Printed prescriptions are short lines/columns, not paragraphs.
  await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });
  return worker;
}

async function buildScheduler(): Promise<Scheduler> {
  return withProcessGuard(async () => {
    const scheduler = createScheduler();
    const workers = await Promise.all(
      Array.from({ length: POOL_SIZE }, () => createPreparedWorker())
    );
    for (const worker of workers) scheduler.addWorker(worker);
    return scheduler;
  });
}

/**
 * Lazily builds the pool on first use, memoizing the in-flight promise
 * so concurrent first-requests share one build rather than racing to
 * create two pools. A failed build is NOT kept memoized — it is reset
 * so the next request retries (on a warm instance, or after a redeploy
 * that fixes whatever was missing, the pool may well build fine), and
 * the real reason is logged for diagnostics — this is what used to be
 * an invisible process crash that surfaced only as a generic 502.
 */
function getScheduler(): Promise<Scheduler> {
  if (!schedulerPromise) {
    schedulerPromise = buildScheduler().catch((err) => {
      console.error(
        "[medora] Tesseract worker pool failed to build (will retry on next request):",
        err instanceof Error ? err.message : err
      );
      schedulerPromise = null;
      throw err;
    });
  }
  return schedulerPromise;
}

/**
 * Forces the OCR engine to build now rather than on first request. See
 * instrumentation.ts. Returns which engine is in use so the warmup
 * response can report it. Bounded so a cold-start build that can't
 * finish inside the budget rejects here rather than hanging the warmup
 * request until the host kills the function (which surfaces as a
 * generic 502).
 */
export async function warmUp(): Promise<{ engine: "pool" | "in-process" }> {
  if (useInProcessEngine) {
    await withTimeout(warmUpInProcess(), POOL_BUILD_TIMEOUT_MS, "Tesseract in-process engine init");
    return { engine: "in-process" };
  }
  try {
    await withTimeout(getScheduler(), POOL_BUILD_TIMEOUT_MS, "Tesseract worker pool build");
    return { engine: "pool" };
  } catch (err) {
    // The memoized build keeps running in the background regardless (a
    // later request could still pick up a finished pool), but this
    // instance now relies on the in-process engine so requests don't
    // keep paying the failed build.
    switchToInProcess(err);
    return { engine: "in-process" };
  }
}

export async function recognizeText(image: Buffer): Promise<string> {
  if (useInProcessEngine) {
    return withTimeout(recognizeTextInProcess(image), RECOGNIZE_TIMEOUT_MS, "Tesseract in-process recognize");
  }

  try {
    const scheduler = await withTimeout(getScheduler(), POOL_BUILD_TIMEOUT_MS, "Tesseract worker pool build");
    const {
      data: { text },
    } = await withTimeout(
      withProcessGuard(() => scheduler.addJob("recognize", image)),
      RECOGNIZE_TIMEOUT_MS,
      "Tesseract recognize"
    );
    return text;
  } catch (err) {
    // Pool path failed (crash, sandbox blocks worker threads, or the
    // build couldn't finish in budget). Retry the SAME image through the
    // in-process engine so the request still succeeds, and stop trying
    // the pool for this instance.
    switchToInProcess(err);
    return withTimeout(recognizeTextInProcess(image), RECOGNIZE_TIMEOUT_MS, "Tesseract in-process recognize");
  }
}
