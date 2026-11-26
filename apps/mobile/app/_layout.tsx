import { Stack } from "expo-router";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { validateApiBaseUrl } from "../src/api/client/environment";
import { AppProviders } from "../src/api/queries/provider";
import { TypographyProvider } from "../src/design/typography";
import { Screen, Text } from "../src/components/ui";
import { View } from "react-native";
import { BootStartup, releaseNativeSplash } from "../src/features/splash/BootStartup";
import { colors } from "../src/design/tokens";
import { StartupOtherDestination } from "../src/features/splash/StartupReadiness";

export default function RootLayout() {
  let baseUrl: string;
  try {
    baseUrl = validateApiBaseUrl(process.env.EXPO_PUBLIC_API_BASE_URL);
  } catch (error) {
    return (
      <SafeAreaProvider>
        <View
          style={{ flex: 1 }}
          onLayout={() => {
            void releaseNativeSplash().catch(() => {});
          }}
        >
          <Screen title="App configuration needed">
            <Text accessibilityRole="alert">
              {error instanceof Error
                ? error.message
                : "The API address could not be verified."}
            </Text>
          </Screen>
        </View>
      </SafeAreaProvider>
    );
  }
  return (
    <SafeAreaProvider>
      <TypographyProvider>
        <BootStartup>
          <StatusBar style="dark" />
          <AppProviders baseUrl={baseUrl}>
            <StartupOtherDestination>
              <Stack
                screenOptions={{
                  headerShown: false,
                  animation: "none",
                  contentStyle: { backgroundColor: colors.action },
                }}
              />
            </StartupOtherDestination>
          </AppProviders>
        </BootStartup>
      </TypographyProvider>
    </SafeAreaProvider>
  );
}
