import { secureStorage } from "../../auth/secure-storage";

// Native retains the existing serialized, registered SecureStore abstraction.
export const readOnboardingPreference = () => secureStorage.get("onboarding.v1");
export const writeOnboardingCompletion = () =>
  secureStorage.set("onboarding.v1", "complete");
