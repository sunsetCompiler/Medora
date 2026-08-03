/**
 * CORS for the handful of routes medora-web (a browser client, unlike the
 * mobile app's React Native fetch which isn't subject to CORS at all)
 * calls directly — currently just the public waitlist endpoint. An
 * allowlist rather than "*" so a future authenticated route (e.g.
 * account deletion, sent with an Authorization header) can reuse this
 * without opening it up to arbitrary origins.
 */
const ALLOWED_ORIGINS = new Set(["https://medoraapp.com", "https://www.medoraapp.com", "http://localhost:3000"]);

export function corsHeaders(origin: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    Vary: "Origin",
  };
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
  }
  return headers;
}

export function corsPreflight(request: Request): Response {
  return new Response(null, { status: 204, headers: corsHeaders(request.headers.get("origin")) });
}
