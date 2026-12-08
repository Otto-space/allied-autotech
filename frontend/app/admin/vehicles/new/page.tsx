import { GoogleDriveConfigProvider } from "@/app/components/google-drive-import";
import { googleDrivePickerConfig } from "@/lib/google-drive-picker-config";
import type { Metadata } from "next";
import { NewVehicleRecord } from "@/app/components/vehicle-record-form";
import "./vehicle-create.css";
export const metadata: Metadata = { title: "Add vehicle record" };
export default function Page() {
  return (
    <GoogleDriveConfigProvider config={googleDrivePickerConfig(process.env)}>
      <NewVehicleRecord />
    </GoogleDriveConfigProvider>
  );
}
