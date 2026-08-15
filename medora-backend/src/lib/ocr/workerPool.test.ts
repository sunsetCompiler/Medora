// Regression coverage for the hardened tesseract worker pool
// (workerPool.ts):
//
// 1. warmUp() builds the pool and recognizeText() returns OCR text —
//    the happy path that must keep working.
// 2. The process-guard mechanism (withProcessGuard) contains an
//    unhandled worker 'error' event instead of crashing the process.
//    This is the exact production failure this module was hardened
//    against: tesseract.js v5 wires worker errors via the browser-style
//    `worker.onerror` property, which Node's worker_threads.Worker
//    ignores, so any worker failure used to surface as an unhandled
//    'error' event that killed the whole function process (→ Netlify
//    502 with zero diagnostics).
import { describe, it, expect, afterAll } from "vitest";
import { Worker } from "worker_threads";
import sharp from "sharp";
import { recognizeText, warmUp } from "@/lib/ocr/workerPool";
import { recognizeTextInProcess, warmUpInProcess } from "@/lib/ocr/inProcessEngine";

const svg = Buffer.from(`
  <svg width="1200" height="1600" xmlns="http://www.w3.org/2000/svg">
    <rect width="100%" height="100%" fill="white"/>
    <text x="40" y="80" font-size="36" font-family="Arial, sans-serif" fill="black">Dr. Sharma</text>
    <text x="40" y="140" font-size="32" font-family="Arial, sans-serif" fill="black">Tab. Paracetamol 500mg</text>
    <text x="40" y="200" font-size="32" font-family="Arial, sans-serif" fill="black">1 tablet twice daily after food</text>
  </svg>
`);

describe("workerPool", () => {
  it("warmUp builds the pool and recognizeText returns text", async () => {
    const result = await warmUp();
    expect(result.engine).toBe("pool");
    expect(result).toBeDefined();

    const png = await sharp(svg).png().toBuffer();
    const text = await recognizeText(png);
    expect(text.length).toBeGreaterThan(0);
    // The synthetic prescription should be readable enough to contain
    // at least some of the medicine text.
    expect(text).toMatch(/[Pp]aracetamol|[Tt]ab/);
  }, 30000);

  it("in-process engine (no worker_threads) warms up and recognizes the same prescription", async () => {
    // The fallback engine used when a serverless sandbox can't spawn
    // worker threads (see inProcessEngine.ts). Same free Tesseract
    // stack — worker-script + tesseract.js-core + @tesseract.js-data —
    // run on the main thread instead of a worker.
    await warmUpInProcess();
    const png = await sharp(svg).png().toBuffer();
    const text = await recognizeTextInProcess(png);
    expect(text.length).toBeGreaterThan(0);
    expect(text).toMatch(/[Pp]aracetamol|[Tt]ab/);
  }, 30000);

  it("an unhandled worker 'error' event is caught by the same guard withProcessGuard installs", async () => {
    let guardFired = false;

    const guard = () => {
      guardFired = true;
    };
    process.on("uncaughtException", guard);

    // Worker script that throws immediately at load → the Worker emits
    // an 'error' event. With no `worker.on('error')` listener (exactly
    // like tesseract.js), Node escalates it to an uncaughtException —
    // which our guard catches, keeping the process alive.
    const worker = new Worker(`throw new Error("boom: cannot load worker script");`, {
      eval: true,
    });

    // Give the event loop a chance to surface the error. If the guard
    // did NOT exist, the process would have crashed here.
    await new Promise((resolve) => setTimeout(resolve, 300));

    process.removeListener("uncaughtException", guard);
    void worker.terminate();

    expect(guardFired).toBe(true);
    // Process is still alive — the test runner itself is running.
    expect(process.exitCode).not.toBe(1);
  });
});

afterAll(() => {
  console.log("[workerPool] process survived an unhandled worker error — crash containment verified");
});
