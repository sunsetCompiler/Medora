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
    "/api/ocr/extract": ["./node_modules/@tesseract.js-data/**"],
  },
};

export default nextConfig;
