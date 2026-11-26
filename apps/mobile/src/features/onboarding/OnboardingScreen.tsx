import { useEffect, useState } from "react";
import {
  Image,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router, Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { Button, Text } from "../../components/ui";
import { colors } from "../../design/tokens";
import { useBrandFonts } from "../../design/typography";
import { onboardingLayout, onboardingState } from "./state";
import { OnboardingNavigationBar } from "./OnboardingNavigationBar";
import { OnboardingPagination } from "./OnboardingPagination";
import { useStartupDestination } from "../splash/StartupReadiness";

export function OnboardingScreen({
  preview = false,
  step = 1,
  onPreviewStep,
}: {
  preview?: boolean;
  step?: 1 | 2 | 3;
  onPreviewStep?: (step: 1 | 2 | 3) => void;
}) {
  const { width, height } = useWindowDimensions();
  const { split, gutter, headline } = onboardingLayout(width, height);
  const insets = useSafeAreaInsets();
  const fonts = useBrandFonts();
  const {
    ready: markDestinationReady,
    pending: markDestinationPending,
    fail: markDestinationFailed,
  } = useStartupDestination(step === 1 ? "/onboarding" : `/onboarding/${step}`);
  const [loadedPhoto, setLoadedPhoto] = useState<number | null>(null);
  useEffect(() => {
    markDestinationPending();
  }, [step, markDestinationPending]);
  useEffect(() => {
    if (fonts && loadedPhoto === step) markDestinationReady();
  }, [fonts, loadedPhoto, step, markDestinationReady]);
  const titleSize = Math.min(headline, Math.min(width - gutter * 2, 480) / 11.2);
  const garage = step === 2;
  const connected = step === 3;
  const garageTitleSize = Math.min(headline, Math.min(width - gutter * 2, 480) / 10.5);
  // Supplied 1200x896 photo: favour the SUV at roughly one third of its width.
  const photoPanelWidth = split ? width * 0.6 : width;
  const photoWidth = Math.max(photoPanelWidth, height * (1200 / 896));
  const photoLeft = Math.max(
    photoPanelWidth - photoWidth,
    Math.min(0, photoPanelWidth / 2 - photoWidth * 0.33),
  );
  // Keep the technician's face/tablet in view when a wide viewport crops vertically.
  const connectedPhotoWidth = Math.max(photoPanelWidth, height * (286 / 512));
  const connectedPhotoHeight = connectedPhotoWidth * (512 / 286);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);
  const [focused, setFocused] = useState(false);
  const previewNotice = () =>
    Alert.alert(
      "Onboarding development preview",
      "Saved preferences are unchanged. Disable EXPO_PUBLIC_PREVIEW_ONBOARDING_01 and reload to return to normal startup.",
    );
  const skip = async () => {
    if (preview) {
      previewNotice();
      return;
    }
    if (pending) return;
    setPending(true);
    setError(false);
    try {
      await onboardingState.complete();
      router.replace("/(tabs)");
    } catch {
      setError(true);
    } finally {
      setPending(false);
    }
  };
  const back = () => {
    if (preview) {
      if (onPreviewStep) onPreviewStep(connected ? 2 : 1);
      else previewNotice();
    } else router.dismissTo(connected ? "/onboarding/2" : "/onboarding");
  };
  return (
    <View testID="onboarding-screen" style={styles.screen}>
      {!preview && (
        <Stack.Screen
          options={{
            contentStyle: { backgroundColor: colors.ink },
          }}
        />
      )}
      <StatusBar style="light" />
      <OnboardingNavigationBar preview={preview} />
      <View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          { overflow: "hidden" },
          split && { width: "60%" },
        ]}
      >
        <Image
          accessible={false}
          onLoad={() => setLoadedPhoto(step)}
          onError={markDestinationFailed}
          source={
            connected
              ? require("../../../assets/images/onboarding-03-background.webp")
              : garage
                ? require("../../../assets/images/onboarding-02-baclground.png")
                : require("../../../assets/images/onboarding-01-background.webp")
          }
          resizeMode="cover"
          style={[
            StyleSheet.absoluteFill,
            { width: "100%", height: "100%" },
            garage && { width: photoWidth, left: photoLeft, right: undefined },
            connected && {
              width: connectedPhotoWidth,
              height: connectedPhotoHeight,
              left: (photoPanelWidth - connectedPhotoWidth) / 2,
              right: undefined,
              top: Math.max(
                height - connectedPhotoHeight,
                Math.min(0, height / 2 - connectedPhotoHeight * 0.4),
              ),
              bottom: undefined,
            },
          ]}
        />
        <View
          style={[
            StyleSheet.absoluteFill,
            {
              backgroundImage: split
                ? "linear-gradient(to right, transparent 30%, #080c0f 100%)"
                : connected
                  ? "linear-gradient(to bottom, rgba(8,12,15,0.18) 0%, rgba(8,12,15,0.6) 25%, rgba(8,12,15,0.8) 48%, #080c0f 80%)"
                  : height < 700
                    ? "linear-gradient(to bottom, rgba(8,12,15,0.12) 25%, rgba(8,12,15,0.7) 48%, #080c0f 65%)"
                    : "linear-gradient(to bottom, rgba(8,12,15,0.12) 25%, rgba(8,12,15,0.3) 48%, #080c0f 80%)",
            },
          ]}
        />
      </View>
      <ScrollView
        testID="onboarding-scroll"
        style={{ flex: 1 }}
        contentContainerStyle={{
          flexGrow: 1,
          paddingTop: insets.top + 16,
          paddingBottom: Math.max(insets.bottom, 24) + 16,
          paddingLeft: Math.max(insets.left, gutter),
          paddingRight: Math.max(insets.right, gutter),
        }}
      >
        <View
          style={{
            flexDirection: "row",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <View />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Skip introduction and explore"
            accessibilityState={{ disabled: pending }}
            disabled={pending}
            onPress={skip}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            style={({ pressed }) => ({
              alignSelf: "flex-end",
              minHeight: 48,
              minWidth: 48,
              justifyContent: "center",
              paddingHorizontal: 8,
              backgroundColor: "transparent",
              opacity: pressed ? 0.7 : 1,
            })}
          >
            <Text
              style={{
                color: colors.white,
                textDecorationLine: focused ? "underline" : "none",
              }}
            >
              Skip
            </Text>
          </Pressable>
        </View>
        <View style={{ flex: 1, minHeight: split ? 24 : height * 0.36 }} />
        <View
          style={{
            width: "100%",
            maxWidth: 480,
            alignSelf: split ? "flex-end" : "flex-start",
            gap: 20,
          }}
        >
          <OnboardingPagination page={step} />
          {step !== 1 ? (
            <Text
              accessibilityRole="header"
              style={{
                fontFamily: fonts ? "NippoRegular" : undefined,
                fontWeight: "normal",
                fontSize: garageTitleSize,
                lineHeight: garageTitleSize * 1.25,
                color: colors.white,
              }}
            >
              {connected ? "Stay Connected, Every Step." : "Your Garage. Your Way."}
            </Text>
          ) : (
            <View
              accessibilityRole="header"
              accessible
              accessibilityLabel="Everything Automotive, One Companion."
            >
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                style={{
                  fontFamily: fonts ? "NippoRegular" : undefined,
                  fontWeight: "normal",
                  fontSize: titleSize,
                  lineHeight: titleSize * 1.25,
                  color: colors.white,
                }}
              >
                {"Everything\u00a0Automotive,"}
              </Text>
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                style={{
                  fontFamily: fonts ? "NippoRegular" : undefined,
                  fontWeight: "normal",
                  fontSize: titleSize,
                  lineHeight: titleSize * 1.25,
                  color: colors.action,
                }}
              >
                One Companion.
              </Text>
            </View>
          )}
          <Text style={{ color: "#e4e4e4", fontSize: 17, lineHeight: 26 }}>
            {connected
              ? "Request appointments, follow booking updates, review invoices and make secure payments."
              : garage
                ? "Save your vehicles, keep their details organized and make future service bookings easier."
                : "Explore automotive services, browse parts and discover vehicles—all in one convenient place."}
          </Text>
          {error ? (
            <Text accessibilityRole="alert" style={{ color: colors.white }}>
              {connected
                ? "Your introduction preference could not be saved. Please try Get Started or Skip again."
                : "Your introduction preference could not be saved. Please try Skip again."}
            </Text>
          ) : null}
          <View
            testID="onboarding-controls"
            style={{
              paddingTop: 12,
              flexDirection: "row",
              gap: step !== 1 ? 12 : 0,
              alignItems: "stretch",
            }}
          >
            {step !== 1 ? (
              <View
                style={{
                  flexShrink: 0,
                  minWidth: (Math.min(width - gutter * 2, 480) - 12) / 3.4,
                  maxWidth: (Math.min(width - gutter * 2, 480) - 12) * 0.45,
                }}
              >
                <BackControl onPress={back} disabled={pending} />
              </View>
            ) : null}
            <View style={{ flex: 1 }}>
              <Button
                label={connected ? "Get Started →" : "Next →"}
                focusColor={colors.white}
                disabled={pending || !fonts}
                onPress={() => {
                  if (connected) {
                    void skip();
                    return;
                  }
                  if (preview) {
                    if (onPreviewStep) onPreviewStep(garage ? 3 : 2);
                    else previewNotice();
                  } else router.push(garage ? "/onboarding/3" : "/onboarding/2");
                }}
              />
            </View>
          </View>
        </View>
      </ScrollView>
      <View
        pointerEvents="none"
        testID="onboarding-bottom-continuation"
        style={{
          position: "absolute",
          bottom: 0,
          left: 0,
          right: 0,
          height: Math.max(insets.bottom, 1),
          backgroundColor: colors.ink,
        }}
      />
    </View>
  );
}
function BackControl({ onPress, disabled }: { onPress(): void; disabled: boolean }) {
  const [focused, setFocused] = useState(false);
  const fonts = useBrandFonts();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Back"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={({ pressed }) => ({
        minHeight: 48,
        minWidth: 48,
        flex: 1,
        justifyContent: "center",
        paddingHorizontal: 12,
        paddingVertical: 12,
        borderRadius: 12,
        backgroundColor: colors.body,
        borderWidth: 1,
        borderColor: focused ? colors.white : colors.muted,
        opacity: pressed || disabled ? 0.6 : 1,
      })}
    >
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        style={{
          color: colors.white,
          fontFamily: fonts ? "Quicksand_600SemiBold" : undefined,
          textAlign: "center",
        }}
      >
        Back
      </Text>
    </Pressable>
  );
}
const styles = StyleSheet.create({ screen: { flex: 1, backgroundColor: colors.ink } });
