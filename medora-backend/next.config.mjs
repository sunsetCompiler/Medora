/** @type {import('next').NextConfig} */
const nextConfig = {
  eslint: {
    ignoreDuringBuilds: true,
  },
  // Next.js bundling breaks tesseract.js's internal worker-script path
  // resolution (naptha/tesseract.js#868 — a known, still-open upstream
  // issue). Excluding it from bundling and letting Node require() it
  // natively from node_modules avoids that entirely.
  serverExternalPackages: ["tesseract.js"],
  // lookup.ts reads data/processed/*.json with fs.readFileSync at
  // runtime (not a static import, on purpose — see lookup.ts). Next's
  // file tracing can't see that dynamic path by itself, so serverless
  // deployments (Vercel, etc.) need it declared explicitly or the
  // files won't be included in the deployed function bundle.
  outputFileTracingIncludes: {
    "/api/medicines/search": ["./data/processed/**"],
    // tesseract.js-core ships Emscripten loader .js files AND the
    // matching .wasm binaries; the loader locates the .wasm at RUNTIME
    // via a path relative to its own __dirname (tesseract.js-core reads
    // e.g. tesseract-core-simd-lstm.wasm next to tesseract-core-simd-lstm.js),
    // so Next's static tracer only picks up the .js files. Without the
    // .wasm files in the serverless bundle, loading the core aborts with
    // ENOENT inside the worker thread, which tesseract.js v5 turns into
    // an unhandled 'error' -> whole function process crashes -> Netlify
    // returns HTTP 502. Declaring the whole package dir ships the .wasm
    // binaries at the exact path the loader reads.
    "/api/ocr/extract": [
      "./node_modules/@tesseract.js-data/**",
      "./node_modules/tesseract.js-core/**",
    ],
    "/api/warmup": [
      "./node_modules/@tesseract.js-data/**",
      "./node_modules/tesseract.js-core/**",
    ],
  },
};

export default nextConfig;
