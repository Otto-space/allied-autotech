import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type PropsWithChildren,
} from "react";
import { View } from "react-native";

export type DestinationStatus = "pending" | "ready" | "error";
export const StartupReadinessContext = createContext<{
  routeKey: string;
  preview: boolean;
  report(key: string, status: DestinationStatus): void;
  fail(key: string): void;
} | null>(null);

export function useStartupDestination(route?: string) {
  const context = useContext(StartupReadinessContext);
  const key = context?.preview ? "preview" : (route ?? context?.routeKey ?? "/");
  const report = context?.report;
  const fail = context?.fail;
  return {
    ready: useCallback(
      (failed = false) => report?.(key, failed ? "error" : "ready"),
      [report, key],
    ),
    pending: useCallback(() => report?.(key, "pending"), [report, key]),
    fail: useCallback(() => fail?.(key), [fail, key]),
  };
}

// Non-visual layout signal: loading/redirecting Home never reports ready.
export function StartupDestination({
  children,
  failed = false,
  enabled = true,
}: PropsWithChildren<{ failed?: boolean; enabled?: boolean }>) {
  const { ready, pending } = useStartupDestination();
  const [laidOut, setLaidOut] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    pending();
    if (!laidOut) return;
    const frame = requestAnimationFrame(() => ready(failed));
    return () => {
      cancelAnimationFrame(frame);
      pending();
    };
  }, [laidOut, enabled, failed, pending, ready]);
  return (
    <View style={{ flex: 1 }} onLayout={() => setLaidOut(true)}>
      {children}
    </View>
  );
}

export function StartupOtherDestination({ children }: PropsWithChildren) {
  const context = useContext(StartupReadinessContext);
  const key = context?.routeKey ?? "/";
  // Home and onboarding report their real resolved state separately.
  return (
    <StartupDestination
      enabled={!context?.preview && key !== "/" && !key.startsWith("/onboarding")}
    >
      {children}
    </StartupDestination>
  );
}
