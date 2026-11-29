import { useEffect, useState } from "react";
import { Image, View } from "react-native";
import { useApi } from "../../api/client/context";
import { Text } from "../../components/ui";
import { colors } from "../../design/tokens";
import type { CatalogueService } from "../services/contracts";

export function ServiceImage({ image }: { image: CatalogueService["image"] }) {
  const api = useApi();
  const [uri, setUri] = useState<string | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    // The parent keys this component by URL, so a changed image starts fresh.
    if (!image) return;
    const timer = setTimeout(() => controller.abort(), 15000);
    void api
      .loadServiceImage(image.url, controller.signal)
      .then(
        (value) => {
          if (!controller.signal.aborted) setUri(value);
        },
        () => {
          /* Optional photography must never hide the service itself. */
        },
      )
      .finally(() => clearTimeout(timer));
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [api, image]);

  const style = { width: "100%" as const, height: 145, borderRadius: 12 };
  return uri ? (
    <Image
      source={{ uri }}
      accessibilityLabel={image?.altText?.trim() || undefined}
      accessible={Boolean(image?.altText?.trim())}
      resizeMode="cover"
      style={style}
      onError={() => setUri(null)}
    />
  ) : (
    <View
      style={[
        style,
        {
          backgroundColor: colors.canvas,
          justifyContent: "center",
          alignItems: "center",
        },
      ]}
    >
      <Text style={{ color: colors.muted }}>Service image unavailable</Text>
    </View>
  );
}
