import { Animated, Image, StyleSheet, useWindowDimensions } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { colors } from "../../design/tokens";

// Only opacity animates. The emblem and red surface never move or scale.
export function AnimatedSplash({
  onLayout,
  onImageReady,
  onImageError,
  opacity,
}: {
  onLayout(): void;
  onImageReady(): void;
  onImageError(): void;
  opacity: Animated.Value;
}) {
  const { width } = useWindowDimensions();
  return (
    <Animated.View
      testID="boot-splash"
      onLayout={onLayout}
      style={[styles.surface, { opacity }]}
    >
      <SafeAreaView style={styles.center}>
        <Image
          accessibilityLabel="Allied AutoTech"
          accessible
          accessibilityRole="image"
          source={require("../../../assets/brand/splash-icon.png")}
          onLoad={onImageReady}
          onError={onImageError}
          resizeMode="contain"
          // The supplied square icon's opaque emblem occupies 60% of its width.
          // Keep that file intact and size its visible emblem to about 15%.
          style={{ width: width * 0.25, height: width * 0.25 }}
        />
      </SafeAreaView>
    </Animated.View>
  );
}
const styles = StyleSheet.create({
  surface: {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    zIndex: 100,
    backgroundColor: colors.action,
  },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
});
