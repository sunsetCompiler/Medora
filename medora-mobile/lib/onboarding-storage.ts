import AsyncStorage from '@react-native-async-storage/async-storage';

const ONBOARDING_KEY = 'medora-has-onboarded';
const TERMS_KEY = 'medora-agreed-to-terms';
// Namespaced by uid (not a single global flag) — a device that logs
// into Patient A, then Caregiver B, must show B their OWN first-login
// walkthrough/profile-setup, not silently skip it because A already
// completed theirs (Part 21 cross-account isolation; Scenario 11).
const WALKTHROUGH_KEY_PREFIX = 'medora-has-seen-walkthrough-';
const PROFILE_ONBOARDING_KEY_PREFIX = 'medora-has-completed-profile-onboarding-';

/** True once the person has completed Welcome -> Notifications -> Terms agreement. */
export async function hasCompletedOnboarding(): Promise<boolean> {
  return (await AsyncStorage.getItem(ONBOARDING_KEY)) === 'true';
}

export async function markOnboardingComplete(): Promise<void> {
  await AsyncStorage.setItem(ONBOARDING_KEY, 'true');
}

/** True once the person has explicitly agreed to the Terms & Privacy Policy. */
export async function hasAgreedToTerms(): Promise<boolean> {
  return (await AsyncStorage.getItem(TERMS_KEY)) === 'true';
}

export async function markAgreedToTerms(): Promise<void> {
  await AsyncStorage.setItem(TERMS_KEY, 'true');
}

/** True once THIS uid has seen the brief post-first-login walkthrough. */
export async function hasSeenWalkthrough(uid: string): Promise<boolean> {
  return (await AsyncStorage.getItem(WALKTHROUGH_KEY_PREFIX + uid)) === 'true';
}

export async function markWalkthroughSeen(uid: string): Promise<void> {
  await AsyncStorage.setItem(WALKTHROUGH_KEY_PREFIX + uid, 'true');
}

/** True once THIS uid has completed the post-signup profile step (role/name/age/emergency contact/accessibility preference). */
export async function hasCompletedProfileOnboarding(uid: string): Promise<boolean> {
  return (await AsyncStorage.getItem(PROFILE_ONBOARDING_KEY_PREFIX + uid)) === 'true';
}

export async function markProfileOnboardingComplete(uid: string): Promise<void> {
  await AsyncStorage.setItem(PROFILE_ONBOARDING_KEY_PREFIX + uid, 'true');
}
