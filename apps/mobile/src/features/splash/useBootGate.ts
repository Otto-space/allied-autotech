import { useEffect, useRef, useState } from "react";

export const minimumSplashMs = 3000;

// TODO D04: native authentication and server-verified role routing are undecided.
// No token, credential lookup, or session persistence is implemented here.
export async function getStoredSession(): Promise<null> {
  return null;
}

export type SessionCheck = () => Promise<unknown | null>;
type CheckState =
  { status: "pending" | "error" } | { status: "success"; session: unknown | null };

export function useBootGate(
  checkSession: SessionCheck = getStoredSession,
  visible = true,
) {
  const heldMs = useRef(0);
  const [elapsed, setElapsed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [check, setCheck] = useState<CheckState>({ status: "pending" });

  useEffect(() => {
    if (!visible) return;
    const startedAt = Date.now();
    // Strict Mode effect replay and retry never restart the mount's minimum hold.
    const timer = setTimeout(
      () => setElapsed(true),
      Math.max(0, minimumSplashMs - heldMs.current),
    );
    return () => {
      clearTimeout(timer);
      heldMs.current += Date.now() - startedAt;
    };
  }, [visible]);

  useEffect(() => {
    let active = true;
    Promise.resolve()
      .then(checkSession)
      .then(
        (session) => {
          if (active) setCheck({ status: "success", session });
        },
        () => {
          if (active) setCheck({ status: "error" });
        },
      );
    return () => {
      active = false;
    };
  }, [checkSession, attempt]);

  const retry = () => {
    setCheck({ status: "pending" });
    setAttempt((value) => value + 1);
  };
  if (check.status === "error")
    return {
      status: "error" as const,
      holdComplete: elapsed,
      initializationStatus: "error" as const,
      retry,
    };
  if (!elapsed || check.status !== "success")
    return {
      status: "pending" as const,
      holdComplete: elapsed,
      initializationStatus:
        check.status === "success" ? ("success" as const) : ("pending" as const),
      retry,
    };
  return {
    status: "ready" as const,
    holdComplete: elapsed,
    initializationStatus: "success" as const,
    // This is a destination intent, never proof of permissions. Production only
    // returns null. D04 must verify the session and role before enabling auth.
    destination: check.session === null ? ("/onboarding" as const) : ("/(tabs)" as const),
    retry,
  };
}
