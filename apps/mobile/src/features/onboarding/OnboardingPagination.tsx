import { View } from "react-native";
import { colors } from "../../design/tokens";

export function OnboardingPagination({ page }: { page: 1 | 2 | 3 }) {
  return (
    <View
      accessible
      accessibilityLabel={`Introduction, page ${page} of 3`}
      style={{ flexDirection: "row", gap: 8 }}
    >
      {[1, 2, 3].map((index) => (
        <View
          key={index}
          style={{
            height: 6,
            width: index === page ? 28 : 6,
            borderRadius: 4,
            backgroundColor: index === page ? colors.action : "#aaaaaa",
          }}
        />
      ))}
    </View>
  );
}
