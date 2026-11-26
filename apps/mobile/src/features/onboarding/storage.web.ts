// Browser storage is only for this non-sensitive preference. Authentication
// remains in the existing secure-storage abstraction with no browser fallback.
// Preserve the existing native key namespace; never enumerate or clear storage.
const key = "aat.companion.value.onboarding.v1";

export async function readOnboardingPreference(): Promise<string | null> {
  return window.localStorage.getItem(key);
}

export async function writeOnboardingCompletion(): Promise<void> {
  window.localStorage.setItem(key, "complete");
}
