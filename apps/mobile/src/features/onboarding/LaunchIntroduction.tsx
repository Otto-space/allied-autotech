import { useEffect, useState, type PropsWithChildren } from "react";
import { Redirect } from "expo-router";
import { Button, Screen, Text } from "../../components/ui";
import { onboardingState } from "./state";
import { StartupDestination } from "../splash/StartupReadiness";

export function LaunchIntroduction({
  children,
  enabled = true,
}: PropsWithChildren<{ enabled?: boolean }>) {
  const [state, setState] = useState<"loading" | "complete" | "new" | "error">("loading");
  const [attempt, retry] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    onboardingState.isComplete().then(
      (complete) => {
        if (active && __DEV__)
          console.info(
            `[onboarding] preference=${complete ? "complete; destination=signed-out main app" : "incomplete; destination=onboarding"}`,
          );
        if (active) setState(complete ? "complete" : "new");
      },
      () => {
        if (active && __DEV__)
          console.warn("[onboarding] preference read failed; destination=retry");
        if (active) setState("error");
      },
    );
    return () => {
      active = false;
    };
  }, [attempt, enabled]);
  if (!enabled || state === "complete")
    return <StartupDestination>{children}</StartupDestination>;
  if (state === "new") return <Redirect href="/onboarding" />;
  return (
    <StartupDestination failed={state === "error"} enabled={state === "error"}>
      <Screen title="Allied AutoTech">
        <Text>
          {state === "error"
            ? "Your introduction preference could not be read."
            : "Opening your app…"}
        </Text>
        {state === "error" ? (
          <Button
            label="Try again"
            onPress={() => {
              setState("loading");
              retry((value) => value + 1);
            }}
          />
        ) : null}
      </Screen>
    </StartupDestination>
  );
}
