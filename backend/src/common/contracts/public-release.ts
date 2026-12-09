export interface PublicReleaseSettings {
  PUBLIC_LAUNCH_MODE: "full" | "browse_enquiries" | "catalogue";
  BOOKING_REQUESTS_ENABLED: boolean;
  PRODUCT_PURCHASES_ENABLED: boolean;
  DEPLOYMENT_ENV?: "local" | "staging" | "production";
  VEHICLE_TRANSACTIONS_ENABLED?: boolean;
}

/** Independent release controls; policy/ownership/capacity checks still apply. */
export function bookingRequestsEnabled(settings: PublicReleaseSettings): boolean {
  return settings.PUBLIC_LAUNCH_MODE === "full" && settings.BOOKING_REQUESTS_ENABLED;
}

export function productPurchasesEnabled(settings: PublicReleaseSettings): boolean {
  return settings.PUBLIC_LAUNCH_MODE === "full" && settings.PRODUCT_PURCHASES_ENABLED;
}

/** Vehicle commerce is independently held during production Scope 2. */
export function vehicleTransactionsEnabled(settings: PublicReleaseSettings): boolean {
  return (
    productPurchasesEnabled(settings) &&
    (settings.DEPLOYMENT_ENV !== "production" ||
      settings.VEHICLE_TRANSACTIONS_ENABLED === true)
  );
}
