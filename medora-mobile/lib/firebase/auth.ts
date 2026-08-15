import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  updateProfile,
  GoogleAuthProvider,
  signInWithCredential,
  sendPasswordResetEmail,
  sendEmailVerification,
  type User,
  type AuthError,
} from "firebase/auth";
import { doc, setDoc } from "firebase/firestore";
import { auth, firestore } from "./config";
import { createUserProfile } from "./firestore";

/**
 * Maps Firebase Auth error codes to messages a user can act on, rather
 * than surfacing "Firebase: Error (auth/invalid-credential)." verbatim.
 */
function toFriendlyAuthError(err: unknown): Error {
  const code = (err as AuthError)?.code;

  switch (code) {
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
      return new Error("That email or password isn't right. Please try again.");
    case "auth/email-already-in-use":
      return new Error("An account with this email already exists — try signing in instead.");
    case "auth/weak-password":
      return new Error("Please choose a password with at least 6 characters.");
    case "auth/invalid-email":
      return new Error("Please enter a valid email address.");
    case "auth/too-many-requests":
      return new Error("Too many attempts. Please wait a moment and try again.");
    case "auth/quota-exceeded":
      return new Error("Email sending is temporarily unavailable. Please try again in a few minutes.");
    case "auth/operation-not-allowed":
      return new Error("Email verification isn't available for this account right now.");
    case "auth/unauthorized-continue-uri":
      return new Error("The verification link couldn't be created. Please try again.");
    case "auth/network-request-failed":
      return new Error("You appear to be offline. Please check your connection and try again.");
    default:
      return err instanceof Error ? err : new Error("Something went wrong. Please try again.");
  }
}

export async function signUpWithEmail(
  email: string,
  password: string,
  displayName: string
): Promise<User> {
  try {
    const credential = await createUserWithEmailAndPassword(auth, email, password);
    await updateProfile(credential.user, { displayName });
    await createUserProfile(credential.user.uid, { email, displayName });
    // Fire-and-forget — a failed verification email shouldn't block
    // account creation; the person can request another one from
    // Profile at any time via resendVerificationEmail below. The
    // failure is logged (not swallowed) so a silent "no email ever
    // arrived" is diagnosable instead of faking success; the Profile
    // resend surfaces the real reason to the user.
    sendEmailVerification(credential.user).catch((err) => {
      console.warn(
        "[medora] Initial verification email failed to send:",
        (err as AuthError)?.code ?? (err instanceof Error ? err.message : err)
      );
    });
    return credential.user;
  } catch (err) {
    throw toFriendlyAuthError(err);
  }
}

/** Sends a password reset email via Firebase Auth's own flow — the actual reset happens on Firebase's hosted page, this just triggers the real email. */
export async function resetPassword(email: string): Promise<void> {
  try {
    await sendPasswordResetEmail(auth, email.trim());
  } catch (err) {
    throw toFriendlyAuthError(err);
  }
}

/** Resends the verification email to the current user — used from Profile when someone signed up a while ago and never verified, or the original email expired. */
export async function resendVerificationEmail(): Promise<void> {
  if (!auth.currentUser) {
    throw new Error("You need to be signed in to do that.");
  }
  try {
    await sendEmailVerification(auth.currentUser);
  } catch (err) {
    throw toFriendlyAuthError(err);
  }
}

/** Firebase Auth caches emailVerified on the User object client-side; reload() re-fetches it from the server so "I just verified, now check again" actually reflects reality. */
export async function refreshEmailVerificationStatus(): Promise<boolean> {
  if (!auth.currentUser) return false;
  await auth.currentUser.reload();
  return auth.currentUser.emailVerified;
}

export async function signInWithEmail(email: string, password: string): Promise<User> {
  try {
    const credential = await signInWithEmailAndPassword(auth, email, password);
    return credential.user;
  } catch (err) {
    throw toFriendlyAuthError(err);
  }
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

/**
 * Updates the signed-in user's display name in both Firebase Auth
 * (what auth.currentUser.displayName reflects) and the Firestore
 * profile doc (what createUserProfile/getUserProfile read), then
 * returns a fresh User reference for callers to hand to
 * useAuthStore's setUser — updateProfile() mutates the SDK's User
 * object in place, and handing that same object reference back to a
 * Zustand store wouldn't trigger a re-render anywhere reading
 * `user.displayName`, since nothing about the reference itself
 * changed.
 */
export async function updateDisplayName(displayName: string): Promise<User> {
  if (!auth.currentUser) {
    throw new Error("You need to be signed in to do that.");
  }

  try {
    await updateProfile(auth.currentUser, { displayName });
    await setDoc(doc(firestore, "users", auth.currentUser.uid), { displayName }, { merge: true });

    // A shallow clone with the same prototype (so any User instance
    // methods still work) but a new object reference.
    return Object.assign(
      Object.create(Object.getPrototypeOf(auth.currentUser)),
      auth.currentUser
    );
  } catch (err) {
    throw toFriendlyAuthError(err);
  }
}

/**
 * Exchanges a Google OAuth id_token (obtained via expo-auth-session,
 * see lib/hooks/use-google-auth.ts) for a Firebase credential.
 */
export async function signInWithGoogleIdToken(idToken: string): Promise<User> {
  try {
    const credential = GoogleAuthProvider.credential(idToken);
    const result = await signInWithCredential(auth, credential);

    // First-time Google sign-in also needs a Firestore profile.
    // createUserProfile is itself idempotent (it checks for an existing
    // doc before writing), so calling it on every Google sign-in — not
    // just the first — never clobbers an existing profile.
    await createUserProfile(result.user.uid, {
      email: result.user.email ?? "",
      displayName: result.user.displayName ?? "",
    });

    return result.user;
  } catch (err) {
    throw toFriendlyAuthError(err);
  }
}

export function subscribeToAuthChanges(
  callback: (user: User | null) => void
): () => void {
  return onAuthStateChanged(auth, callback);
}

export function getCurrentUser(): User | null {
  return auth.currentUser;
}
