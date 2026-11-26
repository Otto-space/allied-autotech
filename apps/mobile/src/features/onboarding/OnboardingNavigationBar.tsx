import type { ComponentType } from "react";

// Web and iOS have no Android system navigation bar to configure.
export const OnboardingNavigationBar: ComponentType<{ preview: boolean }> = () => null;
