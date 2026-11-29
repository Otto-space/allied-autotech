import {
  resolvePublicMediaUrl,
  loadPublicMedia,
  type PublicMediaFetcher,
} from "../../src/api/client/public-media";
import { serviceSchema } from "../../src/features/services/contracts";
import { serviceFixture, serviceId } from "../fixtures/services";
import { fixtureFileReader } from "../fixtures/media";

fixtureFileReader();

const base = "http://127.0.0.1:4318/api/v1";
const path = `/api/v1/public/media/images/${serviceId}`;
const image = {
  id: serviceId,
  url: path,
  altText: "Synthetic image",
  width: 1,
  height: 1,
  sortOrder: 0,
  isPrimary: true,
};
const category = {
  id: serviceId,
  name: "Synthetic category",
  slug: "synthetic-category",
};

test("service projection preserves nullable image/category and public metadata", () => {
  expect(
    serviceSchema.parse({ ...serviceFixture, image: null, category: null }),
  ).toMatchObject({ image: null, category: null });
  expect(serviceSchema.parse({ ...serviceFixture, image, category })).toMatchObject({
    image,
    category,
  });
  expect(
    serviceSchema.parse({ ...serviceFixture, image: undefined, category: undefined }),
  ).toMatchObject({
    image: null,
    category: null,
  });
  expect(serviceSchema.parse({ ...serviceFixture, image: { url: 42 } }).image).toBeNull();
});

test("relative public images resolve against backend origin, not /api/v1 twice", () => {
  expect(resolvePublicMediaUrl(base, path)).toBe(`http://127.0.0.1:4318${path}`);
  expect(resolvePublicMediaUrl(base, `http://127.0.0.1:4318${path}`)).toBe(
    `http://127.0.0.1:4318${path}`,
  );
});

test.each([
  `https://unapproved.invalid${path}`,
  `http://127.0.0.1:5000${path}`,
  `//127.0.0.1:4318${path}`,
  `http://user:password@127.0.0.1:4318${path}`,
  `data:image/png;base64,AAAA`,
  "javascript:alert(1)",
  "/api/v1/admin/media/images/x",
  `${path}?token=secret`,
  `${path}#fragment`,
  `${path}/../${serviceId}`,
  `/api/v1/public/media/images/%2e%2e/${serviceId}`,
  ` ${path}`,
  `${path}\\x`,
  "/api/v1/public/media/images/not-an-id",
])("rejects unapproved media URL %s", (value) => {
  expect(resolvePublicMediaUrl(base, value)).toBeNull();
});

function response(overrides = {}) {
  return {
    ok: true,
    redirected: false,
    url: `http://127.0.0.1:4318${path}`,
    headers: new Headers({ "Content-Type": "image/png" }),
    blob: async () => new Blob(["synthetic image bytes"], { type: "image/png" }),
    ...overrides,
  };
}

test("media request omits credentials, rejects redirects and supplies only Accept", async () => {
  const fetcher = jest
    .fn<ReturnType<PublicMediaFetcher>, Parameters<PublicMediaFetcher>>()
    .mockResolvedValue(response());
  const signal = new AbortController().signal;
  await expect(loadPublicMedia(base, path, fetcher, signal)).resolves.toMatch(
    /^data:image\/png;base64,/,
  );
  expect(fetcher).toHaveBeenCalledWith(`http://127.0.0.1:4318${path}`, {
    method: "GET",
    credentials: "omit",
    redirect: "error",
    cache: "no-store",
    headers: { Accept: "image/jpeg,image/png,image/webp" },
    signal,
  });
});

test.each([
  { ok: false },
  { redirected: true },
  { url: "https://unapproved.invalid/image" },
  { headers: new Headers({ "Content-Type": "image/svg+xml" }) },
  { headers: new Headers({ "Content-Type": "text/html" }) },
  { headers: new Headers({ "Content-Type": "image/png", "Content-Length": "10485761" }) },
  { blob: async () => new Blob([]) },
])(
  "unavailable/redirected/non-raster/oversized media fails safely: %j",
  async (override) => {
    const fetcher = jest
      .fn<ReturnType<PublicMediaFetcher>, Parameters<PublicMediaFetcher>>()
      .mockResolvedValue(response(override));
    await expect(
      loadPublicMedia(base, path, fetcher, new AbortController().signal),
    ).rejects.toThrow();
  },
);

test("invalid URLs are rejected before any media request", async () => {
  const fetcher = jest.fn();
  await expect(
    loadPublicMedia(
      base,
      "https://unapproved.invalid/image",
      fetcher,
      new AbortController().signal,
    ),
  ).rejects.toThrow();
  expect(fetcher).not.toHaveBeenCalled();
});
