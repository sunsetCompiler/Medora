import AsyncStorage from '@react-native-async-storage/async-storage';

const ONBOARDING_KEY = 'medora-has-onboarded';
const TERMS_KEY = 'medora-agreed-to-terms';
const WALKTHROUGH_KEY = 'medora-has-seen-walkthrough';
const PROFILE_ONBOARDING_KEY = 'medora-has-completed-profile-onboarding';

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

/** True once the person has seen the brief post-first-login walkthrough. */
export async function hasSeenWalkthrough(): Promise<boolean> {
  return (await AsyncStorage.getItem(WALKTHROUGH_KEY)) === 'true';
}

export async function markWalkthroughSeen(): Promise<void> {
  await AsyncStorage.setItem(WALKTHROUGH_KEY, 'true');
}

/** True once the person has completed the post-signup profile step (name/age/emergency contact/accessibility preference). */
export async function hasCompletedProfileOnboarding(): Promise<boolean> {
  return (await AsyncStorage.getItem(PROFILE_ONBOARDING_KEY)) === 'true';
}

export async function markProfileOnboardingComplete(): Promise<void> {
  await AsyncStorage.setItem(PROFILE_ONBOARDING_KEY, 'true');
}
