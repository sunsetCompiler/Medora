import axios from "axios";
import { auth } from "@/lib/firebase/config";

/**
 * medora-backend's URL. Set EXPO_PUBLIC_API_URL in your .env (or
 * app config) to point at wherever the Next.js backend is running —
 * e.g. http://192.168.1.50:3000 for a local backend reachable from a
 * physical device on the same network, or your deployed backend URL.
 *
 * EXPO_PUBLIC_ prefixed env vars are the Expo-supported way to expose
 * config to client code; see https://docs.expo.dev/guides/environment-variables/
 */
const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL;

if (!API_BASE_URL) {
  console.warn(
    "[medora] EXPO_PUBLIC_API_URL is not set — API calls to medora-backend will fail. " +
      "Add it to your .env file, e.g. EXPO_PUBLIC_API_URL=http://192.168.1.50:3000"
  );
}

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 60000, // OCR can genuinely take a while on a large image
  headers: { "Content-Type": "application/json" },
});

/**
 * Attaches the signed-in user's Firebase ID token to every request
 * that doesn't already carry an Authorization header (a handful of
 * call sites, e.g. lib/api/invitationsBackend.ts, set one explicitly
 * per-call already and are left untouched). Several medora-backend
 * routes — OCR, AI extraction, Ask Medora, safety lookups, scheduling
 * — used to accept requests from anyone with no signed-in account at
 * all; they now require this token server-side (see verifyRequest()
 * on that side), so every request from this client needs to carry it.
 * Best-effort here: if no user is signed in, the request goes out
 * without the header and the backend correctly rejects it with 401 —
 * this interceptor never throws or blocks a request itself, since
 * some call sites may legitimately run before a session exists.
 */
apiClient.interceptors.request.use(async (config) => {
  if (!config.headers?.Authorization) {
    const token = await auth.currentUser?.getIdToken().catch(() => undefined);
    if (token) config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export class ApiError extends Error {
  constructor(
    message: string,
    public status?: number
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/** Normalizes axios errors into a consistent, user-presentable error. */
export function toApiError(error: unknown): ApiError {
  if (axios.isAxiosError(error)) {
    // No `response` at all means the request never reached the server
    // (offline, DNS failure, the backend is completely down, or the
    // 60s timeout above elapsed) — axios's own message for this is the
    // literal string "Network Error", which isn't something to show a
    // person mid-prescription-scan. A response WITH a status still
    // prefers the backend's own structured { error } message.
    if (!error.response) {
      return new ApiError("You appear to be offline. Check your connection and try again.");
    }
    const message =
      (error.response.data as { error?: string } | undefined)?.error ??
      error.message ??
      "Something went wrong talking to the server.";
    return new ApiError(message, error.response.status);
  }
  if (error instanceof Error) return new ApiError(error.message);
  return new ApiError("Something went wrong talking to the server.");
}
