/** @type {import('next').NextConfig} */
const nextConfig = {
  eslint: {
    ignoreDuringBuilds: true,
  },
  // lookup.ts reads data/processed/*.json with fs.readFileSync at
  // runtime (not a static import, on purpose — see lookup.ts). Next's
  // file tracing can't see that dynamic path by itself, so serverless
  // deployments (Vercel, etc.) need it declared explicitly or the
  // files won't be included in the deployed function bundle.
  outputFileTracingIncludes: {
    "/api/medicines/search": ["./data/processed/**"],
  },
};

export default nextConfig;
