export type GoogleDrivePickerConfig = {
  clientId: string;
  apiKey: string;
  appId: string;
};

/** Browser configuration only. The API key must be restricted by referrer and API. */
export function googleDrivePickerConfig(
  env: Record<string, string | undefined>,
): GoogleDrivePickerConfig | null {
  if (env.GOOGLE_DRIVE_PICKER_ENABLED !== "true") return null;
  const clientId = env.GOOGLE_DRIVE_PICKER_CLIENT_ID?.trim() ?? "";
  const apiKey = env.GOOGLE_DRIVE_PICKER_API_KEY?.trim() ?? "";
  const appId = env.GOOGLE_DRIVE_PICKER_APP_ID?.trim() ?? "";
  if (
    !/^[A-Za-z0-9-]+\.apps\.googleusercontent\.com$/.test(clientId) ||
    !/^[A-Za-z0-9_-]{20,100}$/.test(apiKey) ||
    !/^\d{5,30}$/.test(appId)
  )
    return null;
  return { clientId, apiKey, appId };
}
