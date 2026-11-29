import { render, screen, fireEvent, act } from "@testing-library/react-native";
import * as ReactNative from "react-native";
import { Linking } from "react-native";
import { QueryClient, QueryClientProvider, onlineManager } from "@tanstack/react-query";
import PublicHome from "../../src/features/home/PublicHome";
import { ApiContext } from "../../src/api/client/context";
import { apiResponse, serviceFixture, serviceId } from "../fixtures/services";
import { createApiClient } from "../../src/api/client";
import { LaunchIntroduction } from "../../src/features/onboarding/LaunchIntroduction";
import { secureStorage } from "../../src/auth/secure-storage";
import { fixtureFileReader } from "../fixtures/media";

fixtureFileReader();

const mockPush = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush }),
  Redirect: ({ href }: { href: string }) => {
    const { Text } = jest.requireActual("react-native");
    return <Text>{href}</Text>;
  },
}));
jest.mock("../../src/design/typography", () => ({ useBrandFonts: () => true }));
jest.mock("../../src/auth/session", () => ({
  useSession: () => ({ sessionGeneration: 0, status: "signed_out" }),
}));
jest.mock("../../src/capabilities", () => ({
  useCapabilities: () => ({
    snapshot: null,
    loading: false,
    error: null,
    retry: jest.fn(),
  }),
}));

async function mount(
  fetcher: typeof fetch = jest.fn(async () => apiResponse({ items: [serviceFixture] })),
  gate = false,
) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  const api = createApiClient("http://127.0.0.1:4318/api/v1", fetcher, 15000, fetcher);
  await render(
    <QueryClientProvider client={client}>
      <ApiContext.Provider value={api}>
        {gate ? (
          <LaunchIntroduction>
            <PublicHome />
          </LaunchIntroduction>
        ) : (
          <PublicHome />
        )}
      </ApiContext.Provider>
    </QueryClientProvider>,
  );
  return { fetcher, client };
}

test("Home shows only public server services and routes to existing service details", async () => {
  const { fetcher } = await mount();
  expect(await screen.findByText(serviceFixture.name)).toBeTruthy();
  expect(screen.getByText("₦12,500.50")).toBeTruthy();
  await fireEvent.press(
    screen.getByRole("button", { name: `View ${serviceFixture.name}` }),
  );
  expect(mockPush).toHaveBeenCalledWith({
    pathname: "/services/[serviceId]",
    params: { serviceId },
  });
  expect(
    jest
      .mocked(fetcher)
      .mock.calls.every(
        ([url, init]) =>
          String(url).endsWith("/public/services") &&
          init?.method === "GET" &&
          init.credentials === "omit",
      ),
  ).toBe(true);
  expect(screen.queryByText("Reserve")).toBeNull();
  expect(screen.queryByText("Live Telemetry")).toBeNull();
});

test("Book a Service explains its boundary and opens existing service discovery only", async () => {
  await mount();
  await screen.findByText(serviceFixture.name);
  await fireEvent.press(screen.getByRole("button", { name: "Book a Service" }));
  expect(
    screen.getByText(/Booking requests are not available in the app yet/),
  ).toBeTruthy();
  expect(mockPush).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole("button", { name: "Browse services →" }));
  expect(mockPush).toHaveBeenCalledWith("/(tabs)/explore");
});

test("public loading remains distinct from empty data", async () => {
  let finish!: (value: Response) => void;
  const pending = new Promise<Response>((resolve) => {
    finish = resolve;
  });
  await mount(jest.fn(() => pending));
  expect(screen.getByRole("progressbar", { name: "Loading services" })).toBeTruthy();
  expect(screen.queryByText(/No services are listed/)).toBeNull();
  await act(async () => finish(apiResponse({ items: [serviceFixture] })));
  expect(await screen.findByText(serviceFixture.name)).toBeTruthy();
});

test("offline public query pauses honestly and reconnect resumes the read", async () => {
  onlineManager.setOnline(false);
  const fetcher = jest.fn(async () => apiResponse({ items: [serviceFixture] }));
  try {
    await mount(fetcher);
    expect(
      screen.getByText("Services are offline. Reconnect to load the catalogue."),
    ).toBeTruthy();
    expect(fetcher).not.toHaveBeenCalled();
    expect(screen.queryByRole("progressbar", { name: "Loading services" })).toBeNull();
    await act(async () => onlineManager.setOnline(true));
    expect(await screen.findByText(serviceFixture.name)).toBeTruthy();
  } finally {
    onlineManager.setOnline(true);
  }
});

test("large native text keeps full labels, uncapped scaling and all guest actions", async () => {
  const dimensions = jest
    .spyOn(ReactNative, "useWindowDimensions")
    .mockReturnValue({ width: 320, height: 640, scale: 1, fontScale: 2 });
  try {
    await mount();
    await screen.findByText(serviceFixture.name);
    for (const label of [
      "Book a Service",
      "Find Parts",
      "Browse Vehicles",
      "My Garage",
    ]) {
      expect(screen.getAllByRole("button", { name: label }).length).toBeGreaterThan(0);
    }
    expect(
      screen.getByRole("header", { name: "Welcome to Allied AutoTech" }).props
        .allowFontScaling,
    ).toBe(true);
    expect(
      screen.getByRole("header", { name: "Welcome to Allied AutoTech" }).props
        .maxFontSizeMultiplier,
    ).toBe(0);
  } finally {
    dimensions.mockRestore();
  }
});

test("Home gate still requires onboarding and preserves completed guest state", async () => {
  await secureStorage.remove("onboarding.v1");
  const fetcher = jest.fn(async () => apiResponse({ items: [] }));
  await mount(fetcher, true);
  expect(await screen.findByText("/onboarding")).toBeTruthy();
  expect(screen.queryByTestId("public-home")).toBeNull();
  expect(fetcher).not.toHaveBeenCalled();
});

test("completed onboarding remains completed during guest Home navigation", async () => {
  await secureStorage.set("onboarding.v1", "complete");
  await mount(undefined, true);
  await screen.findByText(serviceFixture.name);
  await fireEvent.press(screen.getByRole("button", { name: "Book a Service" }));
  await fireEvent.press(screen.getByRole("button", { name: "Close browsing notice" }));
  expect(await secureStorage.get("onboarding.v1")).toBe("complete");
  expect(mockPush).not.toHaveBeenCalled();
});

test("unsupported catalogues explain limitations without authentication or invented inventory", async () => {
  await mount();
  await screen.findByText(serviceFixture.name);
  await fireEvent.press(screen.getByRole("button", { name: "Find Parts" }));
  expect(screen.getByText(/The parts catalogue is not available/)).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Close browsing notice" }));
  expect(screen.queryByText(/The parts catalogue is not available/)).toBeNull();
  await fireEvent.press(screen.getAllByRole("button", { name: "Browse Vehicles" })[0]);
  expect(screen.getByText(/Vehicle listings are not available/)).toBeTruthy();
  expect(mockPush).not.toHaveBeenCalled();
});

test("existing Garage and profile destinations remain signed-out entry points", async () => {
  await mount();
  await screen.findByText(serviceFixture.name);
  await fireEvent.press(screen.getByRole("button", { name: "My Garage" }));
  expect(mockPush).toHaveBeenCalledWith("/(tabs)/garage");
  await fireEvent.press(screen.getByRole("button", { name: "Account options →" }));
  expect(mockPush).toHaveBeenCalledWith("/(tabs)/you");
});

test("an empty public service response stays empty", async () => {
  const fetcher = jest
    .fn<ReturnType<typeof fetch>, Parameters<typeof fetch>>()
    .mockResolvedValue(apiResponse({ items: [] }));
  await mount(fetcher);
  expect(
    await screen.findByText(
      "No services are listed right now. Please check again later.",
    ),
  ).toBeTruthy();
});

test("read failure offers a working retry", async () => {
  const fetcher = jest
    .fn<ReturnType<typeof fetch>, Parameters<typeof fetch>>()
    .mockRejectedValueOnce(new Error("Offline"))
    .mockResolvedValue(apiResponse({ items: [serviceFixture] }));
  await mount(fetcher);
  await fireEvent.press(await screen.findByRole("button", { name: "Try again" }));
  expect(await screen.findByText(serviceFixture.name)).toBeTruthy();
});

test("contact-app failure exposes a usable phone fallback", async () => {
  const open = jest
    .spyOn(Linking, "openURL")
    .mockRejectedValueOnce(new Error("No handler"));
  try {
    await mount();
    await screen.findByText(serviceFixture.name);
    await fireEvent.press(screen.getByRole("button", { name: "Call Desk ↗" }));
    expect(open).toHaveBeenCalledWith("tel:+2348136075567");
    expect(screen.getByText(/Call Allied AutoTech on 08136075567/)).toBeTruthy();
  } finally {
    open.mockRestore();
  }
});

test("Home displays API category and falls back from blank summary to full description", async () => {
  await mount(
    jest.fn(async () =>
      apiResponse({
        items: [
          {
            ...serviceFixture,
            shortDescription: "  ",
            category: {
              id: serviceId,
              name: "Synthetic category",
              slug: "synthetic-category",
            },
          },
        ],
      }),
    ),
  );
  expect(await screen.findByText("Synthetic category")).toBeTruthy();
  expect(screen.getByText(serviceFixture.description)).toBeTruthy();
  expect(screen.getByText("Service image unavailable")).toBeTruthy();
});

test("Home prefers a provided summary and preserves the three-service limit", async () => {
  await mount(
    jest.fn(async () =>
      apiResponse({
        items: [1, 2, 3, 4].map((number) => ({
          ...serviceFixture,
          id: `00000000-0000-4000-8000-00000000000${number}`,
          name: `Synthetic service ${number}`,
        })),
      }),
    ),
  );
  await screen.findByText("Synthetic service 1");
  expect(screen.getAllByText(serviceFixture.shortDescription)).toHaveLength(3);
  expect(screen.queryByText(serviceFixture.description)).toBeNull();
  expect(screen.queryByText("Synthetic service 4")).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "View all services" }));
  expect(mockPush).toHaveBeenCalledWith("/(tabs)/explore");
});

const homeImage = {
  id: serviceId,
  url: `/api/v1/public/media/images/${serviceId}`,
  altText: "Synthetic service photograph",
  sortOrder: 0,
  isPrimary: true,
  width: 1,
  height: 1,
};

test("Home renders returned image bytes and handles native decode failure", async () => {
  const fetcher = jest.fn(async (url) =>
    String(url).endsWith("/public/services")
      ? apiResponse({ items: [{ ...serviceFixture, image: homeImage }] })
      : ({
          ok: true,
          url: `http://127.0.0.1:4318${homeImage.url}`,
          redirected: false,
          headers: new Headers({ "Content-Type": "image/png" }),
          blob: async () => new Blob(["synthetic image bytes"], { type: "image/png" }),
        } as Response),
  );
  await mount(fetcher);
  const image = await screen.findByLabelText(homeImage.altText);
  expect(image.props.source.uri).toMatch(/^data:image\/png;base64,/);
  await fireEvent(image, "error");
  expect(screen.getByText("Service image unavailable")).toBeTruthy();
  await fireEvent.press(
    screen.getByRole("button", { name: `View ${serviceFixture.name}` }),
  );
  expect(mockPush).toHaveBeenCalledWith({
    pathname: "/services/[serviceId]",
    params: { serviceId },
  });
});

test.each(["invalid", "unavailable", "malformed"])(
  "%s service image never hides valid service content",
  async (mode) => {
    const fetcher = jest.fn(async (url) => {
      if (String(url).endsWith("/public/services"))
        return apiResponse({
          items: [
            {
              ...serviceFixture,
              image:
                mode === "malformed"
                  ? { url: 42 }
                  : {
                      ...homeImage,
                      url:
                        mode === "invalid"
                          ? "https://unapproved.invalid/image"
                          : homeImage.url,
                    },
            },
          ],
        });
      throw new Error("Synthetic media unavailable");
    });
    await mount(fetcher);
    expect(await screen.findByText(serviceFixture.name)).toBeTruthy();
    expect(screen.getByText("Service image unavailable")).toBeTruthy();
    expect(screen.queryByLabelText(homeImage.altText)).toBeNull();
    if (mode !== "unavailable") expect(fetcher).toHaveBeenCalledTimes(1);
  },
);
