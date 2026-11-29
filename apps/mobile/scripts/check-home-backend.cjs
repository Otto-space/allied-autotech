// Actual read-only connectivity evidence. No fixtures, API interception or server startup.
const fs = require("node:fs");
const path = require("node:path");
const { validateApiBaseUrl } = require("../src/api/client/environment.ts");
if (!process.env.HOME_ACTUAL_API_URL)
  throw new Error(
    "Set HOME_ACTUAL_API_URL explicitly; this check never infers a backend URL.",
  );
const apiBase = validateApiBaseUrl(process.env.HOME_ACTUAL_API_URL);
if (new URL(apiBase).port === "5155")
  throw new Error(
    "Port 5155 is the documented fixture API, not actual-backend evidence.",
  );

(async () => {
  const probes = [];
  for (const route of ["/public/services", "/public/capabilities"]) {
    try {
      const response = await fetch(`${apiBase}${route}`, {
        method: "GET",
        credentials: "omit",
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.timeout(5000),
      });
      const body = await response.json();
      const items = body.data?.items;
      const fixtureDetected = /fixture|mock|synthetic|verification/i.test(
        [
          body.message,
          body.meta?.requestId,
          ...(Array.isArray(items) ? items.map((item) => item.name) : []),
        ].join(" "),
      );
      probes.push({
        route,
        status: response.status,
        success: body.success === true,
        fixtureDetected,
        publicServiceCount: Array.isArray(items) ? items.length : null,
        publicServiceNames: Array.isArray(items) ? items.map((item) => item.name) : [],
        acceptedPublicResponse:
          response.ok &&
          body.success === true &&
          !fixtureDetected &&
          (route === "/public/services"
            ? Array.isArray(items)
            : body.data?.scope === "POLICY_SUMMARY"),
      });
    } catch (error) {
      probes.push({
        route,
        status: null,
        acceptedPublicResponse: false,
        error: error.cause?.code || error.message,
      });
    }
  }
  const services = probes.find((probe) => probe.route === "/public/services");
  const result = {
    evidenceType: "Actual HTTP requests; no mocked responses",
    apiBase,
    probes,
    actualServicesReceived: services.acceptedPublicResponse,
    homeRenderedFromActualServices: false,
    publicHomeComplete: false,
    note: "Connectivity probes alone never establish rendered Home acceptance or prove backend deployment identity. Fixture-looking responses are rejected. Full service-schema validation remains owned by the existing app client.",
  };
  fs.writeFileSync(
    path.join(
      path.dirname(require.resolve("../package.json")),
      "evidence/public-home-actual-backend.json",
    ),
    JSON.stringify(result, null, 2) + "\n",
  );
  console.log(JSON.stringify(result, null, 2));
  if (!services.acceptedPublicResponse) process.exitCode = 1;
})().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
