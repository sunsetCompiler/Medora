import "server-only";

import path from "path";
import { PSM } from "tesseract.js";

/**
 * In-process Tesseract engine — no worker_threads.
 *
 * WHY this exists: tesseract.js v5's normal path (createWorker) spawns a
 * real Node worker_threads.Worker and wires failures via
 * `worker.onerror = fn` — a browser-style property that Node's Worker
 * ignores, so ANY worker failure becomes an unhandled 'error' event that
 * crashes the whole process. On serverless hosts whose sandbox can't
 * spawn/keep worker threads (Netlify included), that process crash is
 * what the client sees as HTTP 502 with zero diagnostics. The worker
 * pool in workerPool.ts guards against that (clean rejection instead of
 * crash), and this module is the fallback that actually gets OCR done on
 * such hosts: it runs tesseract.js's OWN worker-script on the main
 * thread, using exactly the same free, already-deployed components —
 * tesseract.js/src/worker-script (the same code createWorker runs inside
 * its worker), tesseract.js-core (the WASM engine), @tesseract.js-data
 * (the eng traineddata), node-fetch and zlib. No worker thread, no new
 * dependency, no paid service: same engine, same language data, same
 * output quality — the only difference is that the job runs inline on
 * the request thread.
 *
 * The worker-script keeps its engine state in module-level variables
 * (TessModule, api), so jobs MUST be serialized: this module runs one
 * job at a time through a small FIFO queue. The mobile app scans one
 * prescription per request, so that is not a throughput constraint.
 */

// Same language data as the worker pool (see workerPool.ts). Local
// traineddata means the script reads it from disk instead of hitting the
// CDN, which keeps cold starts fast and works inside a serverless bundle
// (the data dir is traced into the function via next.config.mjs).
const LANG_PATH = path.join(
  process.cwd(),
  "node_modules/@tesseract.js-data/eng/4.0.0_best_int"
);

// tesseract.js v5 ships its worker-script as plain CJS. Next.js
// externalizes the whole tesseract.js package (serverExternalPackages in
// next.config.mjs — see the comment there about naptha/tesseract.js#868),
// so these requires resolve at runtime from the deployed node_modules,
// exactly like the worker-pool path's import of "tesseract.js". The
// modules are loaded lazily so this file's import cost stays near zero
// on hosts that never need it.
interface WorkerScriptLike {
  setAdapter(adapter: Record<string, unknown>): void;
  dispatchHandlers(packet: unknown, send: (message: unknown) => void): void;
}

interface PendingJob {
  resolve: (value: unknown) => void;
  reject: (reason: unknown) => void;
}

let workerScript: WorkerScriptLike | null = null;
let initPromise: Promise<void> | null = null;
let jobSeq = 0;
const pending = new Map<string, PendingJob>();

// Serialization queue: each recognize is chained after the previous one
// so the shared engine state (TessModule/api) is never touched by two
// jobs at once. Each job is individually time-bounded, so a stuck job
// rejects (and the queue advances) rather than stalling every later job.
let queue: Promise<void> = Promise.resolve();

// Upper bound on a single in-process job. A healthy recognize of a
// preprocessed prescription photo takes a few hundred ms.
const JOB_TIMEOUT_MS = Number(process.env.OCR_RECOGNIZE_TIMEOUT_MS) || 8000;

function withJobTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/** Loads the worker-script + node adapters once and returns them. */
function getWorkerScript(): WorkerScriptLike {
  let script = workerScript;
  if (!script) {
    // `require` here is webpack's/Node's require at runtime — the module
    // is external, so these are plain runtime requires of the package's
    // own files (same mechanism the compiled workerPool import uses).
    const requireNode = require as (id: string) => any;
    script = requireNode("tesseract.js/src/worker-script") as WorkerScriptLike;
    const getCore = requireNode("tesseract.js/src/worker-script/node/getCore");
    const gunzip = requireNode("tesseract.js/src/worker-script/node/gunzip");
    const cache = requireNode("tesseract.js/src/worker-script/node/cache");
    const fetch = requireNode("node-fetch");
    script.setAdapter({ getCore, gunzip, fetch, ...cache });
    workerScript = script;
  }
  return script;
}

/**
 * Sends one action to the worker-script and resolves/rejects with the
 * script's "resolve"/"reject" reply. Progress messages are ignored.
 */
function dispatch(action: string, payload: unknown): Promise<unknown> {
  return new Promise<unknown>((resolve, reject) => {
    const jobId = ++jobSeq;
    const key = `${action}-${jobId}`;
    const script = getWorkerScript();
    pending.set(key, { resolve, reject });
    script.dispatchHandlers(
      { workerId: "in-process", jobId, action, payload },
      (message: any) => {
        if (message?.status === "progress") return;
        const job = pending.get(`${message?.action}-${message?.jobId}`);
        if (!job) return;
        pending.delete(`${message?.action}-${message?.jobId}`);
        if (message?.status === "resolve") job.resolve(message.data);
        else job.reject(new Error(String(message?.data ?? message?.status ?? "tesseract worker-script error")));
      }
    );
  });
}

/**
 * One-time engine setup: load the WASM core, read + gunzip the eng
 * traineddata, initialize the Tesseract API and apply the same page
 * segmentation mode the worker pool uses. Memoized; a failed init is
 * reset so the next request retries (mirrors the pool's behavior).
 */
export function warmUpInProcess(): Promise<void> {
  if (!initPromise) {
    initPromise = (async () => {
      await dispatch("load", { options: { lstmOnly: true, corePath: undefined, logging: false } });
      await dispatch("loadLanguage", {
        langs: "eng",
        options: {
          langPath: LANG_PATH,
          dataPath: undefined,
          cachePath: undefined,
          cacheMethod: undefined,
          gzip: true,
          lstmOnly: true,
        },
      });
      await dispatch("initialize", { langs: "eng", oem: 1, config: {} });
      // Printed prescriptions are short lines/columns, not paragraphs
      // (same setting as the worker pool).
      await dispatch("setParameters", { params: { tessedit_pageseg_mode: PSM.SPARSE_TEXT } });
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}

/**
 * Recognizes a (preprocessed) prescription image with the in-process
 * engine. Jobs are serialized so the shared engine state stays safe.
 */
export async function recognizeTextInProcess(image: Buffer): Promise<string> {
  await warmUpInProcess();
  const run = () =>
    withJobTimeout(
      dispatch("recognize", { image, options: {}, output: { text: true } }),
      JOB_TIMEOUT_MS,
      "Tesseract in-process recognize"
    );
  const job = queue.then(run);
  queue = job.then(
    () => undefined,
    () => undefined
  );
  // dispatch() resolves with the worker-script's raw "resolve" data —
  // the dump() result, which carries `text` at the top level (unlike the
  // worker-pool path, where tesseract.js wraps it in `{ data }`).
  const result = await job;
  const text = (result as { text?: string } | undefined)?.text;
  return text ?? "";
}
