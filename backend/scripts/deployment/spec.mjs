import { X509Certificate } from "node:crypto";

export const images = [
  { name: "api", target: "api", repository: "allied-autotech-api" },
  {
    name: "identity-worker",
    target: "worker",
    repository: "allied-autotech-identity-worker",
  },
  {
    name: "general-worker",
    target: "general-worker",
    repository: "allied-autotech-general-worker",
  },
  { name: "migrate", target: "migrate", repository: "allied-autotech-migrate" },
];

export const keyNames = [
  "TOKEN_HASH_KEY",
  "MFA_ENCRYPTION_KEY",
  "OUTBOX_ENCRYPTION_KEY",
  "ASSET_TICKET_KEY",
];

function requireValue(condition, description) {
  if (!condition) throw new Error(description);
}

export function parseTemplate(source) {
  return JSON.parse(source.replace(/^#.*(?:\r?\n|$)/gm, ""));
}

export function validateManifest(manifest, registry) {
  requireValue(
    /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(registry),
    "Invalid registry name.",
  );
  requireValue(
    manifest.registry === registry,
    "Manifest registry does not match inputs.",
  );
  requireValue(/^[a-f0-9]{40}$/.test(manifest.commit), "Missing full Git commit SHA.");
  requireValue(
    manifest.sourceTreeClean === true,
    "Release requires a clean source tree.",
  );
  requireValue(
    manifest.images?.length === images.length,
    "Four pushed images are required.",
  );
  for (const image of images) {
    const entry = manifest.images.find((item) => item.name === image.name);
    requireValue(
      entry?.repository === image.repository &&
        entry.target === image.target &&
        entry.tag === manifest.commit,
      `Incorrect release provenance for ${image.name}.`,
    );
    requireValue(
      /^sha256:[a-f0-9]{64}$/.test(entry.digest),
      `Missing pushed digest for ${image.name}.`,
    );
  }
}

// Only missing deployment values can be supplied. Security flags and component
// scopes remain owned by the reviewed template, never by a generic env override.
export function renderSpec(template, input, manifest, keys) {
  validateManifest(manifest, input.registry);
  requireValue(
    /^[a-z][a-z0-9-]+$/.test(input.region),
    "Provide the actual App Platform region slug.",
  );
  requireValue(
    /^[a-z0-9][a-z0-9-]+$/.test(input.databaseCluster),
    "Provide the existing managed database cluster name.",
  );
  const values = input.values;
  requireValue(values && typeof values === "object", "Deployment values are missing.");
  const paystackMode = input.paystackMode ?? "disabled";
  requireValue(
    ["disabled", "test"].includes(paystackMode),
    "Staging payments must be disabled or test mode.",
  );
  const depositTest = input.bookingDepositTestEnabled === true;
  requireValue(
    input.bookingDepositTestEnabled === undefined ||
      typeof input.bookingDepositTestEnabled === "boolean",
    "Booking deposit test control must be boolean.",
  );
  requireValue(
    paystackMode === "test" ? depositTest : !depositTest,
    "Staging Paystack test mode and booking deposit test must be enabled together.",
  );
  requireValue(
    !depositTest || template.name === "allied-autotech-staging",
    "Booking deposit test is restricted to the staging application.",
  );
  const requiredValues = new Set();
  for (const component of [...template.services, ...template.workers, ...template.jobs]) {
    for (const entry of component.envs) {
      if (entry.value.includes("REPLACE_") && !keyNames.includes(entry.key)) {
        requiredValues.add(
          component.name === "migrate" && ["DB_USER", "DB_PASSWORD"].includes(entry.key)
            ? `MIGRATION_${entry.key}`
            : entry.key,
        );
      }
    }
  }
  for (const name of requiredValues) {
    if (
      ["PAYSTACK_SECRET_KEY", "PAYSTACK_WEBHOOK_SECRET"].includes(name) &&
      paystackMode === "disabled"
    ) {
      requireValue(
        values[name] === "",
        "Disabled payments require empty Paystack credentials.",
      );
      continue;
    }
    requireValue(
      typeof values[name] === "string" &&
        values[name].trim().length > 0 &&
        !/REPLACE_|[<>]|\$\{/.test(values[name]),
      `Provide a real value for ${name}.`,
    );
  }
  requireValue(
    Object.keys(values).every((name) => requiredValues.has(name)),
    "Unknown deployment value; do not override security defaults.",
  );
  requireValue(
    /^[a-z0-9.-]+\.db\.ondigitalocean\.com$/.test(values.DB_HOST),
    "Use the actual Managed PostgreSQL hostname.",
  );
  requireValue(
    /^\d+$/.test(values.DB_PORT) &&
      Number(values.DB_PORT) > 0 &&
      Number(values.DB_PORT) <= 65535,
    "Invalid database port.",
  );
  for (const name of ["DB_USER", "MIGRATION_DB_USER"]) {
    requireValue(
      /^[a-z_][a-z0-9_]*$/.test(values[name]) &&
        !["doadmin", "postgres"].includes(values[name]),
      `Use a dedicated ${name}.`,
    );
  }
  requireValue(
    values.DB_USER !== values.MIGRATION_DB_USER,
    "Runtime and migration roles must differ.",
  );
  requireValue(
    values.DB_PASSWORD !== values.MIGRATION_DB_PASSWORD,
    "Runtime and migration passwords must differ.",
  );
  requireValue(
    paystackMode === "disabled" || values.PAYSTACK_SECRET_KEY.startsWith("sk_test_"),
    "Only a Paystack test key is allowed.",
  );
  if (template.name === "allied-autotech-staging") {
    requireValue(
      paystackMode === "disabled" ||
        (typeof values.PAYSTACK_WEBHOOK_SECRET === "string" &&
          /^whsec_[^\s]{16,}$/.test(values.PAYSTACK_WEBHOOK_SECRET) &&
          values.PAYSTACK_WEBHOOK_SECRET !== values.PAYSTACK_SECRET_KEY),
      "Staging Paystack test mode requires an independent whsec_ webhook secret.",
    );
  }
  requireValue(
    /^[a-f0-9]{64}$/.test(values.PRIVATE_TESTING_PASSWORD),
    "Use a generated 32-byte hexadecimal private-testing password.",
  );
  requireValue(
    /^https:\/\/[a-z0-9-]+\.digitaloceanspaces\.com$/.test(
      values.OBJECT_STORAGE_ENDPOINT,
    ),
    "Use the regional Spaces HTTPS endpoint.",
  );
  requireValue(
    /^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(values.OBJECT_STORAGE_BUCKET),
    "Invalid private bucket name.",
  );
  requireValue(
    Object.keys(keys).length === keyNames.length &&
      keyNames.every(
        (name) =>
          typeof keys[name] === "string" &&
          /^[A-Za-z0-9+/]{43}=$/.test(keys[name]) &&
          Buffer.from(keys[name], "base64").length === 32,
      ),
    "Four independent 32-byte Base64 application keys are required.",
  );
  requireValue(
    new Set(keyNames.map((name) => keys[name])).size === keyNames.length,
    "Application keys must be independent.",
  );
  const ca = Buffer.from(values.DB_SSL_CA_BASE64, "base64");
  requireValue(
    ca.toString("base64") === values.DB_SSL_CA_BASE64 && ca.length <= 1_048_576,
    "Invalid CA Base64 encoding.",
  );
  const certificates = ca
    .toString("utf8")
    .match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g);
  requireValue(
    certificates?.length > 0 &&
      ca
        .toString("utf8")
        .replace(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g, "")
        .trim() === "",
    "CA must contain only PEM certificates.",
  );
  try {
    for (const certificate of certificates) {
      const parsed = new X509Certificate(certificate);
      requireValue(
        parsed.ca &&
          Date.parse(parsed.validTo) > Date.now() &&
          Date.parse(parsed.validFrom) <= Date.now(),
        "CA certificate is not currently valid.",
      );
    }
  } catch {
    throw new Error("Provide a valid, current DigitalOcean CA certificate bundle.");
  }
  const spec = structuredClone(template);
  // The public staging API may use full routing only when unrelated customer
  // writes remain explicitly blocked. Never inherit permissive runtime defaults.
  for (const component of spec.name === "allied-autotech-staging"
    ? [...spec.services, ...spec.workers]
    : []) {
    const flags = Object.fromEntries(component.envs.map((entry) => [entry.key, entry]));
    const expected = {
      PUBLIC_LAUNCH_MODE: "full",
      BOOKING_REQUESTS_ENABLED: "false",
      PRODUCT_PURCHASES_ENABLED: "false",
    };
    if (component.name === "api") expected.BOOKING_DEPOSIT_TEST_ENABLED = "false";
    for (const [name, value] of Object.entries(expected)) {
      requireValue(
        flags[name]?.value === value &&
          flags[name]?.type === "GENERAL" &&
          flags[name]?.scope === "RUN_TIME" &&
          component.envs.filter((entry) => entry.key === name).length === 1,
        `Invalid reviewed staging safeguard: ${component.name}/${name}.`,
      );
    }
    requireValue(
      component.name === "api" || flags.BOOKING_DEPOSIT_TEST_ENABLED === undefined,
      "Deposit test control belongs only on the API.",
    );
    const webhookEntries = component.envs.filter(
      (entry) => entry.key === "PAYSTACK_WEBHOOK_SECRET",
    );
    requireValue(
      component.name === "api"
        ? webhookEntries.length === 1 &&
            webhookEntries[0].value === "REPLACE_PAYSTACK_TEST_WEBHOOK_SECRET" &&
            webhookEntries[0].type === "SECRET" &&
            webhookEntries[0].scope === "RUN_TIME"
        : webhookEntries.length === 0,
      "Independent Paystack webhook secret must be API-only and runtime-secret scoped.",
    );
    for (const name of ["PAYSTACK_LIVE_ENABLED", "PAYMENT_RECONCILIATION_ENABLED"]) {
      if (component.name === "identity-worker") {
        requireValue(
          flags[name] === undefined,
          "Identity worker cannot enable payments.",
        );
      } else {
        requireValue(
          flags[name]?.value === "false",
          `Staging must disable ${component.name}/${name}.`,
        );
      }
    }
  }
  spec.region = input.region;
  spec.databases[0].cluster_name = input.databaseCluster;
  spec.databases[0].db_user = values.DB_USER;
  for (const component of [...spec.services, ...spec.workers, ...spec.jobs]) {
    const released = manifest.images.find((entry) => entry.name === component.name);
    // The Basic tier has one DOCR registry. App Spec requires this field omitted
    // for a single DOCR registry; provenance still verifies its actual name.
    delete component.image.registry;
    component.image.digest = released.digest;
    for (const entry of component.envs) {
      if (entry.key === "PAYSTACK_MODE") entry.value = paystackMode;
      if (entry.key === "BOOKING_DEPOSIT_TEST_ENABLED")
        entry.value = depositTest ? "true" : "false";
      if (entry.key === "PAYMENT_RECONCILIATION_ENABLED") entry.value = "false";
      if (!entry.value.includes("REPLACE_")) continue;
      const name =
        component.name === "migrate" && ["DB_USER", "DB_PASSWORD"].includes(entry.key)
          ? `MIGRATION_${entry.key}`
          : entry.key;
      entry.value = keyNames.includes(entry.key) ? keys[entry.key] : values[name];
      requireValue(
        typeof entry.value === "string",
        `Unresolved ${component.name}/${entry.key}.`,
      );
    }
  }
  requireValue(
    !JSON.stringify(spec).includes("REPLACE_"),
    "Unresolved App Spec placeholders.",
  );
  return spec;
}
