import { initializeApp, getApps, getApp } from "firebase/app";
import { initializeAuth, getAuth, type Auth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { getStorage } from "firebase/storage";
import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

/**
 * Requires a real Firebase project. Create one at
 * https://console.firebase.google.com, enable Authentication
 * (Email/Password + Google providers) and Firestore + Storage, then
 * fill these env vars (EXPO_PUBLIC_ prefix required for Expo to
 * expose them to client code — see
 * https://docs.expo.dev/guides/environment-variables/).
 *
 * This app cannot run without a real project here — there is no way
 * to fake or stub a working Firebase backend.
 */
const firebaseConfig = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
};

if (!firebaseConfig.apiKey) {
  console.warn(
    "[medora] Firebase config is missing — set EXPO_PUBLIC_FIREBASE_* env vars. " +
      "Auth, Firestore, and Storage will not work until a real Firebase project is configured."
  );
}

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

/**
 * initializeAuth + getReactNativePersistence(AsyncStorage) is the
 * documented way to get persistent login on React Native (otherwise
 * auth state is memory-only and users get logged out on every
 * restart). Web platform uses the default browser persistence.
 *
 * Loaded via require() rather than a static import because
 * getReactNativePersistence is only present in the RN bundle of
 * firebase/auth, not the web bundle used when Platform.OS === "web".
 */
function createAuth(): Auth {
  if (Platform.OS === "web") {
    return getAuth(app);
  }

  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { getReactNativePersistence } = require("firebase/auth");
  return initializeAuth(app, {
    persistence: getReactNativePersistence(AsyncStorage),
  });
}

export const auth = createAuth();
export const firestore = getFirestore(app);
export const storage = getStorage(app);
export default app;
