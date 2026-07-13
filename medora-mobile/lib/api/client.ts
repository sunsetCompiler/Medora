import axios from "axios";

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
    const message =
      (error.response?.data as { error?: string } | undefined)?.error ??
      error.message ??
      "Something went wrong talking to the server.";
    return new ApiError(message, error.response?.status);
  }
  if (error instanceof Error) return new ApiError(error.message);
  return new ApiError("Something went wrong talking to the server.");
}
