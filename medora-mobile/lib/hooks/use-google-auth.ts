import { useEffect } from "react";
import * as Google from "expo-auth-session/providers/google";
import * as WebBrowser from "expo-web-browser";
import { signInWithGoogleIdToken } from "@/lib/firebase/auth";

WebBrowser.maybeCompleteAuthSession();

// Falls back to obviously-invalid placeholder IDs when real credentials
// aren't configured. useAuthRequest is always called with a stable
// shape either way (Rules of Hooks requires this hook run unconditionally
// on every render) — promptGoogleSignIn simply refuses to fire the
// request when isConfigured is false, so the placeholders are never
// actually used to attempt a real sign-in.
const PLACEHOLDER_CLIENT_ID = "not-configured";

export function useGoogleAuth(
  onSuccess: () => void,
  onError: (message: string) => void
) {
  const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
  const iosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
  const androidClientId = process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID;
  const isConfigured = Boolean(webClientId && iosClientId && androidClientId);

  const [request, response, promptAsync] = Google.useAuthRequest({
    webClientId: webClientId ?? PLACEHOLDER_CLIENT_ID,
    iosClientId: iosClientId ?? PLACEHOLDER_CLIENT_ID,
    androidClientId: androidClientId ?? PLACEHOLDER_CLIENT_ID,
  });

  useEffect(() => {
    if (!isConfigured) return;
    if (response?.type !== "success") return;

    const idToken = response.authentication?.idToken;
    if (!idToken) {
      onError("Google Sign-In didn't return an ID token.");
      return;
    }

    signInWithGoogleIdToken(idToken)
      .then(onSuccess)
      .catch((err) =>
        onError(err instanceof Error ? err.message : "Google Sign-In failed.")
      );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [response, isConfigured]);

  return {
    isReady: isConfigured && !!request,
    promptGoogleSignIn: () => {
      if (!isConfigured) {
        onError("Google Sign-In is not configured yet.");
        return;
      }
      promptAsync();
    },
  };
}
