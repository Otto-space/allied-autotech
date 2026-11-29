import { useState, type PropsWithChildren } from "react";
import {
  Image,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { Text, Button } from "../../components/ui";
import {
  ErrorState,
  LoadingSkeleton,
  UnavailableCapabilityNotice,
} from "../../components/feedback";
import { useApi } from "../../api/client/context";
import { queryKey } from "../../api/queries";
import { useSession } from "../../auth/session";
import { useCapabilities } from "../../capabilities";
import { useBrandFonts } from "../../design/typography";
import { colors, radius } from "../../design/tokens";
import { servicesSchema, servicePrice } from "../services/contracts";
import { ServiceImage } from "./ServiceImage";

// Verified existing public contact record: frontend/lib/business.ts. No web imports.
const workshop = {
  phone: "tel:+2348136075567",
  whatsapp: "https://wa.me/2348136075567",
  address:
    "133 Stadium Road, beside Kilimanjaro Pizza Jungle Restaurant, Port Harcourt, Rivers State, Nigeria",
};

function Heading({
  children,
  light = false,
  hero = false,
  compact = false,
}: PropsWithChildren<{ light?: boolean; hero?: boolean; compact?: boolean }>) {
  const fonts = useBrandFonts();
  return (
    <Text
      accessibilityRole="header"
      style={{
        fontFamily: fonts ? "NippoRegular" : undefined,
        fontWeight: "normal",
        fontSize: hero ? 27 : compact ? 18 : 22,
        lineHeight: hero ? 34 : compact ? 25 : 30,
        color: light ? colors.white : colors.ink,
      }}
    >
      {children}
    </Text>
  );
}

function Action({
  children,
  onPress,
  label,
  style,
}: PropsWithChildren<{
  onPress: () => void;
  label: string;
  style?: StyleProp<ViewStyle>;
}>) {
  const [focused, setFocused] = useState(false);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={({ pressed }) => [
        styles.card,
        style,
        {
          borderWidth: 2,
          borderColor: focused ? colors.action : "transparent",
          opacity: pressed ? 0.75 : 1,
        },
      ]}
    >
      {children}
    </Pressable>
  );
}

// Small native shapes avoid loading a web icon font or adding a dependency.
function Icon({
  kind,
  red = false,
}: {
  kind: "service" | "parts" | "vehicle" | "garage" | "user" | "help";
  red?: boolean;
}) {
  const color = kind === "user" ? colors.white : red ? colors.action : colors.body;
  return (
    <View
      accessible={false}
      style={[
        styles.icon,
        {
          backgroundColor: kind === "user" ? colors.action : red ? "#ffdad6" : "#e7e8ea",
          borderRadius: kind === "user" ? 20 : 10,
        },
      ]}
    >
      {kind === "service" ? (
        <View style={{ width: 24, height: 26, transform: [{ rotate: "35deg" }] }}>
          <View
            style={{
              position: "absolute",
              width: 4,
              height: 17,
              left: 10,
              bottom: 0,
              backgroundColor: color,
              borderRadius: 2,
            }}
          />
          <View
            style={{
              position: "absolute",
              width: 14,
              height: 14,
              left: 5,
              top: 0,
              borderRadius: 8,
              borderWidth: 3,
              borderColor: color,
            }}
          />
          <View
            style={{
              position: "absolute",
              width: 6,
              height: 7,
              left: 9,
              top: -1,
              backgroundColor: red ? "#ffdad6" : "#e7e8ea",
            }}
          />
        </View>
      ) : kind === "vehicle" || kind === "garage" ? (
        <View
          style={{
            width: 24,
            height: 17,
            borderWidth: 2,
            borderColor: color,
            borderRadius: kind === "garage" ? 2 : 5,
          }}
        >
          <View
            style={{
              height: 5,
              borderBottomWidth: 2,
              borderColor: color,
              marginHorizontal: 3,
            }}
          />
          <View
            style={{
              position: "absolute",
              bottom: -4,
              left: 2,
              width: 4,
              height: 5,
              backgroundColor: color,
            }}
          />
          <View
            style={{
              position: "absolute",
              bottom: -4,
              right: 2,
              width: 4,
              height: 5,
              backgroundColor: color,
            }}
          />
        </View>
      ) : kind === "user" ? (
        <View>
          <View
            style={{
              width: 9,
              height: 9,
              borderWidth: 2,
              borderColor: color,
              borderRadius: 9,
              alignSelf: "center",
            }}
          />
          <View
            style={{
              width: 19,
              height: 10,
              borderWidth: 2,
              borderColor: color,
              borderTopLeftRadius: 12,
              borderTopRightRadius: 12,
              marginTop: 3,
            }}
          />
        </View>
      ) : (
        <Text style={{ fontSize: 27, lineHeight: 32, color, fontWeight: "600" }}>
          {kind === "parts" ? "⌕" : kind === "help" ? "?" : "↗"}
        </Text>
      )}
    </View>
  );
}

export default function PublicHome() {
  const router = useRouter();
  const api = useApi();
  const { sessionGeneration } = useSession();
  const capabilities = useCapabilities();
  const fonts = useBrandFonts();
  const { width, fontScale } = useWindowDimensions();
  const columns =
    fontScale >= 1.5 && width < 600 ? 1 : width >= 900 && fontScale < 1.5 ? 4 : 2;
  const [contactError, setContactError] = useState(false);
  const query = useQuery({
    queryKey: queryKey("public", sessionGeneration, "home-services"),
    queryFn: ({ signal }) => api.get("/public/services", servicesSchema, signal),
  });
  const explore = () => router.push("/(tabs)/explore");
  const [section, setSection] = useState<"vehicles" | "parts" | "booking" | null>(null);
  const openContact = async (url: string) => {
    setContactError(false);
    try {
      await Linking.openURL(url);
    } catch {
      setContactError(true);
    }
  };
  return (
    <SafeAreaView
      testID="public-home"
      edges={["top", "left", "right"]}
      style={styles.screen}
    >
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <View style={{ flex: 1, gap: 2 }}>
            <Heading compact>Welcome to Allied AutoTech</Heading>
            <Text style={styles.muted}>Your automotive companion · Home</Text>
          </View>
          <Action
            label="Guest account options"
            onPress={() => router.push("/(tabs)/you")}
            style={{ padding: 0, backgroundColor: "transparent" }}
          >
            <Icon kind="user" red />
          </Action>
        </View>
        <View style={styles.hero}>
          <Image
            accessible={false}
            source={require("../../../assets/images/onboarding-02-baclground.png")}
            style={[StyleSheet.absoluteFill, { width: "100%", height: "100%" }]}
            resizeMode="cover"
          />
          <View
            style={[
              StyleSheet.absoluteFill,
              {
                backgroundImage:
                  "linear-gradient(to bottom, rgba(8,12,15,0.18), rgba(8,12,15,0.82) 45%, #080c0f 100%)",
              },
            ]}
          />
          <View style={{ gap: 12, padding: 20, paddingTop: 88 }}>
            <Text style={styles.heroBadge}>● ALLIED AUTOTECH · NIGERIA</Text>
            <Heading hero light>
              Everything Automotive.{"\n"}One Companion.
            </Heading>
            <Text style={{ color: "#e4e4e4" }}>
              Explore automotive services, parts and vehicles with Allied AutoTech.
            </Text>
            <View style={styles.buttonRow}>
              <View style={styles.grow}>
                <Button
                  label="Explore Services →"
                  onPress={explore}
                  focusColor={colors.white}
                />
              </View>
              <View style={styles.grow}>
                <Action
                  label="Browse Vehicles"
                  onPress={() => setSection("vehicles")}
                  style={{
                    backgroundColor: "rgba(255,255,255,0.2)",
                    paddingHorizontal: 12,
                    paddingVertical: 12,
                    flex: 1,
                    justifyContent: "center",
                  }}
                >
                  <Text
                    style={{
                      color: colors.white,
                      textAlign: "center",
                      fontFamily: fonts ? "Quicksand_600SemiBold" : undefined,
                    }}
                  >
                    Browse Vehicles
                  </Text>
                </Action>
              </View>
            </View>
          </View>
        </View>
        <View style={styles.sectionTitle}>
          <Heading>What would you like to do?</Heading>
          <Text style={styles.eyebrow}>QUICK ACCESS</Text>
        </View>
        <View style={styles.grid}>
          {(
            [
              {
                kind: "service",
                title: "Book a Service",
                body: "Explore care & diagnostics",
                action: () => setSection("booking"),
              },
              {
                kind: "parts",
                title: "Find Parts",
                body: "Contact us for parts",
                action: () => setSection("parts"),
              },
              {
                kind: "vehicle",
                title: "Browse Vehicles",
                body: "Speak to our team",
                action: () => setSection("vehicles"),
              },
              {
                kind: "garage",
                title: "My Garage",
                body: "Your vehicle space",
                action: () => router.push("/(tabs)/garage"),
              },
            ] as const
          ).map((item) => (
            <Action
              key={item.kind}
              label={item.title}
              onPress={item.action}
              style={{
                flexBasis: columns === 4 ? "22%" : columns === 2 ? "45%" : "100%",
                flexGrow: 1,
                gap: 12,
                padding: 14,
              }}
            >
              <Icon kind={item.kind} red={item.kind === "service"} />
              <Heading compact>{item.title}</Heading>
              <Text style={styles.muted}>{item.body}</Text>
            </Action>
          ))}
        </View>
        {(section || contactError) && (
          <Modal
            transparent
            animationType="none"
            onRequestClose={() => {
              setSection(null);
              setContactError(false);
            }}
          >
            <SafeAreaView
              style={{
                flex: 1,
                justifyContent: "center",
                padding: 24,
                backgroundColor: "rgba(8,12,15,0.65)",
              }}
            >
              <ScrollView
                contentContainerStyle={{ flexGrow: 1, justifyContent: "center" }}
              >
                <View
                  style={[
                    styles.card,
                    { gap: 12, width: "100%", maxWidth: 480, alignSelf: "center" },
                  ]}
                  accessibilityViewIsModal
                  accessibilityLiveRegion="polite"
                >
                  <Heading>
                    {section === "booking"
                      ? "Book a Service"
                      : section === "parts"
                        ? "Find Parts"
                        : section === "vehicles"
                          ? "Browse Vehicles"
                          : "Contact Allied AutoTech"}
                  </Heading>
                  <Text>
                    {section === "booking"
                      ? "Booking requests are not available in the app yet. Browse our services or contact Allied AutoTech to discuss an appointment. Our team confirms availability separately."
                      : section === "parts"
                        ? "The parts catalogue is not available in the app yet. Contact Allied AutoTech to discuss the part you need."
                        : section === "vehicles"
                          ? "Vehicle listings are not available in the app yet. Contact Allied AutoTech for current availability and inspection enquiries."
                          : "Contact our team for help with services, parts or vehicles."}
                  </Text>
                  {section === "booking" && (
                    <Button
                      label="Browse services →"
                      onPress={() => {
                        setSection(null);
                        explore();
                      }}
                    />
                  )}
                  {contactError && (
                    <Text accessibilityRole="alert">
                      This contact app could not be opened. Call Allied AutoTech on
                      08136075567.
                    </Text>
                  )}
                  <Button
                    label="Contact on WhatsApp ↗"
                    variant="secondary"
                    onPress={() => void openContact(workshop.whatsapp)}
                  />
                  <Button
                    label="Close browsing notice"
                    variant="quiet"
                    onPress={() => {
                      setSection(null);
                      setContactError(false);
                    }}
                  />
                </View>
              </ScrollView>
            </SafeAreaView>
          </Modal>
        )}
        <View style={styles.sectionTitle}>
          <View style={styles.grow}>
            <Heading>Our Services</Heading>
            <Text style={styles.muted}>Automotive care for your journey.</Text>
          </View>
          <Action label="View all services" onPress={explore} style={styles.textAction}>
            <Text style={styles.red}>View all →</Text>
          </Action>
        </View>
        {query.fetchStatus === "paused" ? (
          <View style={styles.card} accessibilityLiveRegion="polite">
            <Text accessibilityRole="alert">
              Services are offline. Reconnect to load the catalogue.
            </Text>
          </View>
        ) : query.isPending ? (
          <LoadingSkeleton label="Loading services" />
        ) : query.isError ? (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        ) : !query.data?.items.length ? (
          <View style={styles.card}>
            <Text>No services are listed right now. Please check again later.</Text>
          </View>
        ) : (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 12, paddingBottom: 4 }}
          >
            {query.data.items.slice(0, 3).map((service) => (
              <Action
                key={service.id}
                label={`View ${service.name}`}
                onPress={() =>
                  router.push({
                    pathname: "/services/[serviceId]",
                    params: { serviceId: service.id },
                  })
                }
                style={{ width: Math.min(width - 64, 350), padding: 12, gap: 12 }}
              >
                <ServiceImage
                  key={service.image?.url ?? "missing"}
                  image={service.image}
                />
                {service.category?.name.trim() && (
                  <Text style={styles.eyebrow}>{service.category.name}</Text>
                )}
                <Heading>{service.name}</Heading>
                {(service.shortDescription?.trim() || service.description?.trim()) && (
                  <Text style={styles.muted}>
                    {service.shortDescription?.trim() || service.description?.trim()}
                  </Text>
                )}
                <Text style={{ fontWeight: "600" }}>{servicePrice(service)}</Text>
                <Text style={styles.red}>View service →</Text>
              </Action>
            ))}
          </ScrollView>
        )}
        <View style={styles.sectionTitle}>
          <View style={styles.grow}>
            <Heading>Explore Vehicles</Heading>
            <Text style={styles.muted}>Talk to us about your next vehicle.</Text>
          </View>
        </View>
        <View style={[styles.card, { padding: 0, overflow: "hidden" }]}>
          <Image
            accessible={false}
            source={require("../../../assets/images/onboarding-02-baclground.png")}
            resizeMode="cover"
            style={{ width: "100%", height: width >= 700 ? 280 : 190 }}
          />
          <View style={{ padding: 20, gap: 12 }}>
            <Text style={styles.eyebrow}>VEHICLE ENQUIRIES</Text>
            <Heading>Find your next vehicle.</Heading>
            <Text style={styles.muted}>
              Ask our team about current availability. This photograph is illustrative; it
              is not a vehicle listing.
            </Text>
            <Button
              label="Ask about vehicles ↗"
              variant="secondary"
              onPress={() => void openContact(workshop.whatsapp)}
            />
          </View>
        </View>
        <View
          style={[styles.card, { backgroundColor: colors.body, gap: 16, padding: 20 }]}
        >
          <View style={styles.sectionTitle}>
            <Icon kind="garage" red />
            <Text style={{ color: colors.white }}>Guest Mode</Text>
          </View>
          <Heading light>Make it yours.</Heading>
          <Text style={{ color: "#e4e4e4" }}>
            A personal Garage and booking follow-up will help keep your car care together.
            Keep exploring as a guest: sign-in and account features are not available in
            the app yet.
          </Text>
          <Button
            label="Account options →"
            onPress={() => router.push("/(tabs)/you")}
            focusColor={colors.white}
          />
        </View>
        <View style={[styles.card, { gap: 16 }]}>
          <View style={{ flexDirection: "row", gap: 12 }}>
            <Icon kind="help" red />
            <View style={styles.grow}>
              <Heading>Need help with your vehicle?</Heading>
              <Text style={styles.muted}>
                Contact our Port Harcourt team for help with services, parts or vehicles.
              </Text>
            </View>
          </View>
          <View style={styles.buttonRow}>
            <View style={styles.grow}>
              <Button
                label="Call Desk ↗"
                variant="secondary"
                onPress={() => void openContact(workshop.phone)}
              />
            </View>
            <View style={styles.grow}>
              <Button
                label="WhatsApp Care ↗"
                variant="secondary"
                onPress={() => void openContact(workshop.whatsapp)}
              />
            </View>
          </View>
          <Text style={styles.muted}>{workshop.address}</Text>
        </View>
        {capabilities.loading ? (
          <LoadingSkeleton label="Checking availability" />
        ) : capabilities.error ? (
          <ErrorState error={capabilities.error} onRetry={capabilities.retry} />
        ) : null}
        {!capabilities.loading && !capabilities.snapshot && (
          <UnavailableCapabilityNotice />
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.canvas },
  content: {
    padding: 20,
    paddingBottom: 32,
    gap: 20,
    maxWidth: 1100,
    width: "100%",
    alignSelf: "center",
  },
  header: { flexDirection: "row", gap: 12, alignItems: "center" },
  hero: { backgroundColor: colors.ink, borderRadius: radius.card, overflow: "hidden" },
  heroBadge: {
    color: colors.white,
    backgroundColor: "#46545f",
    borderRadius: 20,
    paddingHorizontal: 10,
    paddingVertical: 5,
    alignSelf: "flex-start",
    fontSize: 11,
    lineHeight: 18,
    fontWeight: "600",
  },
  sectionTitle: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    padding: 16,
    minWidth: 48,
    minHeight: 48,
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
    justifyContent: "space-between",
  },
  icon: {
    width: 40,
    height: 40,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  buttonRow: { flexDirection: "row", flexWrap: "wrap", gap: 10, alignItems: "stretch" },
  grow: { flex: 1, minWidth: 100 },
  muted: { color: colors.muted, fontSize: 14, lineHeight: 21 },
  eyebrow: {
    fontSize: 11,
    lineHeight: 18,
    color: colors.muted,
    fontWeight: "600",
    letterSpacing: 0.6,
  },
  textAction: {
    padding: 8,
    minHeight: 48,
    justifyContent: "center",
    backgroundColor: "transparent",
  },
  red: { color: colors.action, fontWeight: "600" },
});
