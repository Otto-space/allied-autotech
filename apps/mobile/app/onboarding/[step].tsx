import { router, useLocalSearchParams } from "expo-router";
import { ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Button, Text } from "../../src/components/ui";
import { colors } from "../../src/design/tokens";
import { OnboardingScreen } from "../../src/features/onboarding/OnboardingScreen";

export default function OnboardingStep() {
  const { step } = useLocalSearchParams<{ step: string }>();
  if (step === "2") return <OnboardingScreen step={2} />;
  if (step === "3") return <OnboardingScreen step={3} />;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.canvas }}>
      <ScrollView contentContainerStyle={{ padding: 24, gap: 24 }}>
        <Text
          accessibilityRole="header"
          style={{ fontSize: 28, lineHeight: 38, fontWeight: "700", color: colors.ink }}
        >
          Introduction
        </Text>
        <Text>This introduction page is not available.</Text>
      </ScrollView>
      <View style={{ flexDirection: "row", gap: 12, alignItems: "stretch", padding: 24 }}>
        <View style={{ flex: 1 }}>
          <Button
            label="Back to introduction"
            variant="secondary"
            onPress={() => router.replace("/onboarding")}
          />
        </View>
        <View style={{ flex: 2.4 }}>
          <Button
            label="Explore without finishing"
            onPress={() => router.replace("/(tabs)/explore")}
          />
        </View>
      </View>
    </SafeAreaView>
  );
}
