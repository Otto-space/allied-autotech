const trackingKeys = new Set([
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
  "utm_term",
  "utm_id",
  "gclid",
  "fbclid",
]);

export function withoutTrackingParams(input: URLSearchParams) {
  const params = new URLSearchParams();
  for (const [key, value] of input) {
    if (!trackingKeys.has(key)) params.append(key, value);
  }
  return params;
}
