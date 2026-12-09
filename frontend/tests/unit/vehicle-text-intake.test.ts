import { describe, expect, it } from "vitest";
import { parseVehicleText } from "@/lib/forms/vehicle-text-intake";

describe("vehicle details intake", () => {
  it("extracts supplied labelled fields without inventing other facts", () => {
    expect(
      parseVehicleText("Make: Genesis\nYear: 2019\nEngine: 2.0 turbo\nPrice: 22m"),
    ).toEqual({
      fields: { make: "Genesis", year: "2019", engineDetails: "2.0 turbo" },
      conflicts: [],
      features: [],
    });
  });
  it("skips conflicting labels and never treats inherited properties as fields", () => {
    expect(parseVehicleText("Colour: red\nColor: blue\nconstructor: x")).toEqual({
      fields: {},
      conflicts: ["color"],
      features: [],
    });
  });
  it("extracts only explicit feature bullets, deduplicating without splitting commas", () => {
    const result = parseVehicleText(
      "Features:\n- Leather seats\n- Audio, navigation\n- leather seats\nPrice: 22m\n- unrelated",
    );
    expect(result.features).toEqual(["Leather seats", "Audio, navigation"]);
    expect(result.fields).toEqual({});
  });
  it("suggests first-line identity and familiar equipment without inventing a model", () => {
    const result = parseVehicleText(
      "Genesis Advance 2019\nHatchback\nLane assist\n360 camera\nOwner phone: private",
    );
    expect(result.fields).toEqual({
      make: "Genesis",
      year: "2019",
      bodyType: "HATCHBACK",
    });
    expect(result.features).toEqual(["Lane assist", "360 camera"]);
  });
  it("maps only supported reported specifications and flags conflicting body types", () => {
    const result = parseVehicleText(
      "Body type: Sedan\nHatchback\nTransmission: Automatic\nFuel: Petrol\nDrive system: AWD\nPower type: Plug-in hybrid",
    );
    expect(result.fields.bodyType).toBeUndefined();
    expect(result.conflicts).toContain("bodyType");
    expect(result.fields).toMatchObject({
      transmission: "AUTOMATIC",
      fuelType: "PETROL",
      driveType: "AWD",
      powertrain: "PHEV",
    });
    expect(parseVehicleText("Transmission: magic\nFuel: unknown").fields).toEqual({});
  });
  it("rejects a first-line year that conflicts with a labelled year", () => {
    const result = parseVehicleText("Genesis Advance 2019\nYear: 2020");
    expect(result.fields.year).toBeUndefined();
    expect(result.conflicts).toContain("year");
  });
  it("recognises iOS and Android WhatsApp export headers without importing sender information", () => {
    const result = parseVehicleText(
      "[02/12/2026, 10:22:33] Alice: Genesis Advance 2019\n02/12/26, 10:23 AM - Bob: Model: G70\n02/12/26, 10:24 AM - Bob: Lane assist",
    );
    expect(result.fields).toEqual({ make: "Genesis", year: "2019", model: "G70" });
    expect(result.features).toEqual(["Lane assist"]);
    expect(JSON.stringify(result)).not.toContain("Alice");
    expect(JSON.stringify(result)).not.toContain("Bob");
  });
  it("flags conflicting WhatsApp messages instead of choosing a value", () => {
    const result = parseVehicleText(
      "[02/12/2026, 10:22:33] Alice: Year: 2019\n[02/12/2026, 10:23:33] Bob: Year: 2020",
    );
    expect(result.fields.year).toBeUndefined();
    expect(result.conflicts).toContain("year");
  });
  it("ignores invalid year and oversized values", () => {
    expect(parseVehicleText("Year: unknown\nMake: " + "x".repeat(81)).fields).toEqual({});
  });
  it("suggests explicit metric mileage and vehicle identifiers from messages", () => {
    const result = parseVehicleText(
      "[02/12/2026, 10:22:33] Seller: Mileage: 35,000 km\nVIN: 1hgcm82633a004352\nChassis number: JDM-123\nRegistration number: ABC-123",
    );
    expect(result.fields).toMatchObject({
      mileageKm: "35000",
      vin: "1HGCM82633A004352",
      chassisNumber: "JDM-123",
      registrationNumber: "ABC-123",
    });
    expect(parseVehicleText("Odometer (km): 12345").fields.mileageKm).toBe("12345");
  });
  it("does not convert unclear, imperial, malformed or conflicting mileage", () => {
    for (const text of [
      "Mileage: 35000",
      "Mileage: 35000 miles",
      "Mileage: 35,00 km",
      "Mileage: 10000001 km",
      "VIN: invalid",
    ]) {
      expect(parseVehicleText(text).fields).toEqual({});
    }
    const result = parseVehicleText("Mileage: 35,000 km\nMileage (km): 40000");
    expect(result.fields.mileageKm).toBeUndefined();
    expect(result.conflicts).toContain("mileageKm");
  });
  it("suggests clearly stated known models when the year appears before or after the vehicle", () => {
    expect(
      parseVehicleText("2018 Toyota Camry XLE\nMileage: 35,000 km").fields,
    ).toMatchObject({ year: "2018", make: "Toyota", model: "Camry", mileageKm: "35000" });
    expect(parseVehicleText("Lexus RX 350 2020").fields).toMatchObject({
      year: "2020",
      make: "Lexus",
      model: "RX 350",
    });
    expect(parseVehicleText("Genesis Advance 2019").fields.model).toBeUndefined();
    expect(parseVehicleText("Toyota Camry or Corolla 2018").fields.model).toBeUndefined();
  });
  it("treats spacing variants of a model as the same stated value", () => {
    const result = parseVehicleText("Lexus RX 350 2020\nModel: RX350");
    expect(result.fields.model).toBe("RX350");
    expect(result.conflicts).not.toContain("model");
  });
  it("omits a first-line model when an explicit model conflicts", () => {
    const result = parseVehicleText("Toyota Camry 2018\nModel: Corolla");
    expect(result.fields.model).toBeUndefined();
    expect(result.conflicts).toContain("model");
  });
});
