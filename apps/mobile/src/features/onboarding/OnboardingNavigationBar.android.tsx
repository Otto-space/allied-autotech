import { useCallback, useEffect } from "react";
import { useFocusEffect } from "expo-router";
import { NavigationBar } from "expo-navigation-bar";

export function OnboardingNavigationBar({ preview }: { preview: boolean }) {
  // Development preview deliberately has no navigator/focus context.
  return preview ? <PreviewBar /> : <FocusedBar />;
}

function applyOnboardingStyle() {
  NavigationBar.setStyle("light");
  NavigationBar.setHidden(false);
  // Restore the app's theme-derived baseline, rather than SDK 58's hard-coded
  // empty component-stack default (light buttons), on the light main screens.
  return () => NavigationBar.setStyle("auto");
}

function PreviewBar() {
  useEffect(applyOnboardingStyle, []);
  return null;
}

function FocusedBar() {
  // A pushed screen can leave onboarding mounted; unmount-only cleanup is not
  // sufficient. Both blur and unmount remove this screen's styling override.
  useFocusEffect(useCallback(() => applyOnboardingStyle(), []));
  return null;
}
