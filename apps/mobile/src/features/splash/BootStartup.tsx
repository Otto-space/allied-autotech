import { useCallback, useEffect, useMemo, useState, type PropsWithChildren } from "react";
import {
  AccessibilityInfo,
  Animated,
  AppState,
  Easing,
  Platform,
  StyleSheet,
  View,
} from "react-native";
import { usePathname } from "expo-router";
import * as NativeSplash from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { SafeAreaView } from "react-native-safe-area-context";
import { colors } from "../../design/tokens";
import { Button, Text } from "../../components/ui";
import { AnimatedSplash } from "./AnimatedSplash";
import { useBootGate } from "./useBootGate";
import { useBrandFontError } from "../../design/typography";
import { StartupReadinessContext, type DestinationStatus } from "./StartupReadiness";
import {
  DevelopmentOnboardingPreview,
  isOnboardingPreviewEnabled,
} from "../onboarding/DevelopmentPreview";

if (Platform.OS !== "web") {
  void NativeSplash.preventAutoHideAsync().catch(() => {
    console.warn(
      "Native splash hold was unavailable; cold-start verification is required.",
    );
  });
}
export async function releaseNativeSplash() {
  if (Platform.OS !== "web") await NativeSplash.hideAsync();
}
export const splashFadeMs = 400;

export function BootStartup({ children }: PropsWithChildren) {
  const pathname = usePathname() || "/";
  const preview = isOnboardingPreviewEnabled();
  const routeKey = preview ? "preview" : pathname;
  const [cycle, setCycle] = useState(0);
  const [covering, setCovering] = useState(true);
  const [initialized, setInitialized] = useState(false);
  const [failure, setFailure] = useState(false);
  const [failureReady, setFailureReady] = useState(false);
  const [ready, setReady] = useState<Record<string, DestinationStatus>>({});
  const [destinationAttempt, setDestinationAttempt] = useState(0);
  const fontError = useBrandFontError();
  const [active, setActive] = useState(
    AppState.currentState !== "background" && AppState.currentState !== "inactive",
  );
  const [nativeReleased, setNativeReleased] = useState(false);
  const failed = failure || Boolean(fontError);
  const startCycle = useCallback(() => {
    setCovering(true);
    setFailure(false);
    setFailureReady(false);
    setCycle((value) => value + 1);
  }, []);
  useEffect(() => {
    let backgrounded = AppState.currentState === "background";
    const subscription = AppState.addEventListener("change", (state) => {
      setActive(state === "active");
      if (state === "background") backgrounded = true;
      if (state === "active" && backgrounded) {
        backgrounded = false;
        startCycle();
      }
    });
    return () => subscription.remove();
  }, [startCycle]);
  const report = useCallback((key: string, status: DestinationStatus) => {
    setReady((previous) =>
      previous[key] === status ? previous : { ...previous, [key]: status },
    );
  }, []);
  const fail = useCallback(() => {
    setFailure(true);
    setFailureReady(false);
  }, []);
  const failDestination = useCallback(
    (key: string) => {
      if (covering && key === routeKey) fail();
    },
    [covering, routeKey, fail],
  );
  const context = useMemo(
    () => ({ routeKey, preview, report, fail: failDestination }),
    [routeKey, preview, report, failDestination],
  );
  const sessionResolved = useCallback(
    (status: "pending" | "success" | "error") => {
      if (status === "success") setInitialized(true);
      if (status === "error") fail();
    },
    [fail],
  );
  const markNativeReleased = useCallback(() => {
    setNativeReleased(true);
  }, []);
  const finish = useCallback(() => setCovering(false), []);
  return (
    <StartupReadinessContext.Provider value={context}>
      <View style={{ flex: 1, backgroundColor: colors.action }}>
        <View
          key={`destination-${destinationAttempt}`}
          style={{ flex: 1 }}
          pointerEvents={covering || failed ? "none" : "auto"}
          accessibilityElementsHidden={covering || failed}
          importantForAccessibility={covering || failed ? "no-hide-descendants" : "auto"}
        >
          {initialized ? preview ? <DevelopmentOnboardingPreview /> : children : null}
        </View>
        {failed ? (
          <SafeAreaView
            testID="startup-error"
            onLayout={() => setFailureReady(true)}
            style={[
              StyleSheet.absoluteFill,
              {
                backgroundColor: colors.action,
                padding: 24,
                justifyContent: "center",
                gap: 24,
              },
            ]}
            pointerEvents={covering ? "none" : "auto"}
            accessibilityElementsHidden={covering}
            importantForAccessibility={covering ? "no-hide-descendants" : "auto"}
          >
            <StatusBar hidden />
            <Text accessibilityRole="alert" style={{ color: colors.white }}>
              Your app could not finish starting. Please try again.
            </Text>
            <Button
              label="Try again"
              variant="secondary"
              onPress={() => {
                setReady({});
                setDestinationAttempt((value) => value + 1);
                startCycle();
              }}
            />
          </SafeAreaView>
        ) : null}
        {covering ? (
          <SplashPresentation
            key={`splash-${cycle}`}
            active={active}
            destination={ready[routeKey]}
            failureReady={failed && failureReady}
            nativeWasReleased={nativeReleased}
            onNativeReleased={markNativeReleased}
            onInitialization={sessionResolved}
            onFailure={fail}
            onFinish={finish}
          />
        ) : null}
      </View>
    </StartupReadinessContext.Provider>
  );
}

function SplashPresentation({
  active,
  destination,
  failureReady,
  nativeWasReleased,
  onNativeReleased,
  onInitialization,
  onFailure,
  onFinish,
}: {
  active: boolean;
  destination?: DestinationStatus;
  failureReady: boolean;
  nativeWasReleased: boolean;
  onNativeReleased(): void;
  onInitialization(status: "pending" | "success" | "error"): void;
  onFailure(): void;
  onFinish(): void;
}) {
  const [laidOut, setLaidOut] = useState(false);
  const [imageReady, setImageReady] = useState(false);
  const [visible, setVisible] = useState(false);
  const [reducedMotion, setReducedMotion] = useState<boolean | null>(null);
  const [systemUIReady, setSystemUIReady] = useState(false);
  const [opacity] = useState(() => new Animated.Value(1));
  const boot = useBootGate(undefined, visible && active);
  useEffect(
    () => onInitialization(boot.initializationStatus),
    [boot.initializationStatus, onInitialization],
  );
  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(
      (value) => {
        if (mounted) setReducedMotion(value);
      },
      () => {
        if (mounted) setReducedMotion(true);
      },
    );
    const subscription = AccessibilityInfo.addEventListener(
      "reduceMotionChanged",
      setReducedMotion,
    );
    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);
  useEffect(() => {
    if (!laidOut || !imageReady || !active) return;
    let mounted = true;
    let firstFrame = 0,
      secondFrame = 0;
    const painted = () => {
      if (!mounted) return;
      firstFrame = requestAnimationFrame(() => {
        secondFrame = requestAnimationFrame(() => {
          if (mounted) setVisible(true);
        });
      });
    };
    if (nativeWasReleased) painted();
    else
      void releaseNativeSplash().then(
        () => {
          if (mounted) {
            onNativeReleased();
            painted();
          }
        },
        () => {
          if (mounted) {
            onFailure();
            painted();
          }
        },
      );
    return () => {
      mounted = false;
      cancelAnimationFrame(firstFrame);
      cancelAnimationFrame(secondFrame);
    };
  }, [laidOut, imageReady, active, nativeWasReleased, onNativeReleased, onFailure]);
  const canReveal =
    visible &&
    active &&
    boot.holdComplete &&
    (failureReady ||
      destination === "error" ||
      (boot.status === "ready" && destination === "ready"));
  useEffect(() => {
    if (!canReveal || reducedMotion === null) return;
    // Release the splash's status-bar override while still opaque. Destination
    // insets must settle before fading, rather than jumping after the reveal.
    const frame = requestAnimationFrame(() => setSystemUIReady(true));
    return () => cancelAnimationFrame(frame);
  }, [canReveal, reducedMotion]);
  useEffect(() => {
    if (!canReveal || reducedMotion === null || !systemUIReady) return;
    let mounted = true;
    let firstFrame = 0,
      secondFrame = 0;
    let fade: ReturnType<typeof Animated.timing> | undefined;
    firstFrame = requestAnimationFrame(() => {
      secondFrame = requestAnimationFrame(() => {
        if (!mounted) return;
        if (reducedMotion) {
          opacity.setValue(0);
          onFinish();
          return;
        }
        fade = Animated.timing(opacity, {
          toValue: 0,
          duration: splashFadeMs,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: Platform.OS !== "web",
        });
        fade.start(({ finished }) => {
          if (mounted && finished) onFinish();
        });
      });
    });
    return () => {
      mounted = false;
      cancelAnimationFrame(firstFrame);
      cancelAnimationFrame(secondFrame);
      fade?.stop();
    };
  }, [canReveal, reducedMotion, systemUIReady, opacity, onFinish]);
  return (
    <>
      {!systemUIReady && <StatusBar hidden />}
      <AnimatedSplash
        opacity={opacity}
        onLayout={() => setLaidOut(true)}
        onImageReady={() => setImageReady(true)}
        onImageError={() => {
          setImageReady(true);
          onFailure();
        }}
      />
    </>
  );
}
