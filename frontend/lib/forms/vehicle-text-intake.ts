export type VehicleTextField =
  | "mileageKm"
  | "vin"
  | "chassisNumber"
  | "registrationNumber"
  | "make"
  | "model"
  | "year"
  | "trim"
  | "color"
  | "engineDetails"
  | "stockNumber"
  | "engineCode"
  | "cylinders"
  | "ownerReportedIssues"
  | "bodyType"
  | "transmission"
  | "fuelType"
  | "driveType"
  | "powertrain";
export type VehicleTextDraft = Partial<Record<VehicleTextField, string>>;

const labels: Record<string, VehicleTextField> = {
  mileage: "mileageKm",
  "mileage (km)": "mileageKm",
  "odometer (km)": "mileageKm",
  vin: "vin",
  "chassis number": "chassisNumber",
  "registration number": "registrationNumber",
  make: "make",
  "body type": "bodyType",
  body: "bodyType",
  transmission: "transmission",
  "fuel type": "fuelType",
  fuel: "fuelType",
  "drive system": "driveType",
  drivetrain: "driveType",
  "power type": "powertrain",
  powertrain: "powertrain",
  "stock number": "stockNumber",
  "engine code": "engineCode",
  cylinders: "cylinders",
  "owner-reported known issues": "ownerReportedIssues",
  "known issues": "ownerReportedIssues",
  model: "model",
  year: "year",
  "model year": "year",
  trim: "trim",
  colour: "color",
  color: "color",
  engine: "engineDetails",
  "engine details": "engineDetails",
};

const choices: Partial<Record<VehicleTextField, Record<string, string>>> = {
  bodyType: {
    crossover: "CROSSOVER",
    minivan: "MINIVAN",
    sedan: "SEDAN",
    suv: "SUV",
    coupe: "COUPE",
    hatchback: "HATCHBACK",
    wagon: "WAGON",
    pickup: "PICKUP",
    van: "VAN",
    truck: "TRUCK",
    bus: "BUS",
  },
  transmission: {
    automatic: "AUTOMATIC",
    auto: "AUTOMATIC",
    manual: "MANUAL",
    cvt: "CVT",
  },
  fuelType: {
    petrol: "PETROL",
    gasoline: "PETROL",
    diesel: "DIESEL",
    hybrid: "HYBRID",
    electric: "ELECTRIC",
  },
  driveType: { fwd: "FWD", rwd: "RWD", awd: "AWD", "4wd": "FOUR_WD" },
  powertrain: {
    bev: "BEV",
    ev: "BEV",
    "fully electric": "BEV",
    hev: "HEV",
    hybrid: "HEV",
    phev: "PHEV",
    "plug-in hybrid": "PHEV",
    ice: "ICE",
    "internal combustion": "ICE",
  },
};
function supportedChoice(field: VehicleTextField, value: string): string | undefined {
  const values = choices[field];
  if (!values) return value;
  const key = value.trim().toLowerCase();
  return Object.hasOwn(values, key) ? values[key] : undefined;
}
// A short list of familiar equipment descriptions may be suggested exactly as
// supplied. Unknown lines are never silently converted into equipment or facts.
const equipment =
  /^(?:heated (?:seat|seats|steering(?: wheel)?)(?: and ventilated)?|ventilated seats?|lane (?:assist|assistance)|auto(?:matic)? brak(?:e|ing)|front camera|360(?:-degree| degree|°)? (?:camera|surround.view camera)|(?:open roof|sunroof)|park(?:ing)? assist(?:ance)?|leather seats?|apple (?:carplay|play)|memory seats?)$/i;
const makeAtStart =
  /^(Toyota|Lexus|Genesis|Honda|Hyundai|Kia|Nissan|Mazda|Mercedes(?:[- ]Benz)?|BMW|Audi|Volkswagen|Ford|Chevrolet|Peugeot|Renault|Suzuki|Mitsubishi|Land Rover|Jeep|Volvo|Porsche|Changan|Geely|BYD)\b/i;
// Only explicit familiar make/model pairs are suggested; an unknown trim or
// free-form sales claim is never promoted to a model.
const knownModels: Record<string, RegExp> = {
  toyota:
    /^(Camry|Corolla|RAV4|Highlander|Land Cruiser|Prado|Sienna|Venza|Hilux|4Runner|Yaris|Avalon)\b/i,
  lexus:
    /^(RX\s?350|RX\s?450h|ES\s?350|ES\s?300h|GX\s?460|LX\s?570|LX\s?600|NX\s?300|NX\s?350|IS\s?250|IS\s?350)\b/i,
  honda: /^(Accord|Civic|CR[- ]?V|Pilot|Odyssey|HR[- ]?V)\b/i,
  hyundai: /^(Elantra|Sonata|Tucson|Santa Fe|Accent|Palisade)\b/i,
  kia: /^(Sportage|Sorento|Optima|K5|Rio|Cerato|Telluride)\b/i,
  nissan: /^(Altima|Sentra|Rogue|Pathfinder|Murano|X[- ]?Trail)\b/i,
  genesis: /^(G70|G80|G90|GV70|GV80)\b/i,
};
// Remove a WhatsApp export timestamp and sender from a message line. The
// remainder is still treated as unverified source material for one vehicle.
const whatsappHeader =
  /^\s*\[?\s*\d{1,4}[/.\-]\d{1,2}[/.\-]\d{2,4},?\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s*[ap]m)?\s*\]?\s*(?:[-–]\s*)?[^:\r\n]{1,120}:\s*/i;
// Labels and limited first-line hints are suggestions, not verified facts. Conflicting labels are excluded.
export function parseVehicleText(text: string): {
  fields: VehicleTextDraft;
  conflicts: string[];
  features: string[];
} {
  const fields: VehicleTextDraft = {};
  const conflicts = new Set<VehicleTextField>();
  const features: string[] = [];
  let inFeatures = false;
  let firstContent = true;
  let firstLineMake: string | undefined;
  let firstLineModel: string | undefined;
  let firstLineYear: string | undefined;
  const comparable = (field: VehicleTextField, value: string) =>
    field === "model" ? value.toLowerCase().replace(/[\s-]+/g, "") : value.toLowerCase();
  function add(field: VehicleTextField, value: string) {
    if (conflicts.has(field)) return;
    if (fields[field] && comparable(field, fields[field]!) !== comparable(field, value)) {
      delete fields[field];
      conflicts.add(field);
    } else fields[field] = value;
  }
  for (const sourceLine of text.split(/\r?\n/)) {
    const line = sourceLine.replace(/[\u200e\u200f]/g, "").replace(whatsappHeader, "");
    const trimmed = line.trim();
    if (trimmed && firstContent) {
      firstContent = false;
      const first = trimmed.replace(/^[-*•]\s*/, "");
      const identity = first.replace(/^(?:18|19|20)\d{2}\s+/, "");
      const make = identity.match(makeAtStart);
      firstLineMake = make?.[1];
      if (firstLineMake && make && !/\bor\b|\//i.test(identity)) {
        const pattern = knownModels[firstLineMake.toLowerCase()];
        firstLineModel = pattern?.exec(identity.slice(make[0].length).trimStart())?.[1];
      }
      const years = first.match(/\b(?:18|19|20)\d{2}\b/g) ?? [];
      if (years.length === 1) firstLineYear = years[0];
    }
    const standaloneBody = !inFeatures ? supportedChoice("bodyType", trimmed) : undefined;
    if (standaloneBody) {
      add("bodyType", standaloneBody);
      continue;
    }
    if (!inFeatures && equipment.test(trimmed)) {
      if (
        features.length < 40 &&
        !features.some((item) => item.toLowerCase() === trimmed.toLowerCase())
      )
        features.push(trimmed);
      continue;
    }
    if (/^(?:additional |other )?features\s*:\s*$/i.test(trimmed)) {
      inFeatures = true;
      continue;
    }
    if (inFeatures && /^\s*[-*•]\s+/.test(line)) {
      const value = trimmed.replace(/^[-*•]\s+/, "").trim();
      if (
        value &&
        value.length <= 80 &&
        features.length < 40 &&
        !features.some((item) => item.toLowerCase() === value.toLowerCase())
      )
        features.push(value);
      continue;
    }
    if (trimmed) inFeatures = false;
    const match = line.match(/^\s*(?:[-*•]\s*)?([^:]{1,30}):\s*(.+?)\s*$/);
    if (!match) continue;
    const label = match[1].trim().toLowerCase();
    if (!Object.hasOwn(labels, label)) continue;
    const field = labels[label];
    if (!field || conflicts.has(field)) continue;
    let value = supportedChoice(field, match[2].trim());
    if (field === "mileageKm" && value) {
      const explicitKm = /\bkm\s*$/i.test(value) || /\(km\)$/.test(label);
      const numeric = value.replace(/\s*km\s*$/i, "");
      if (!explicitKm || !/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(numeric)) continue;
      value = numeric.replaceAll(",", "");
      if (Number(value) > 10000000) continue;
    }
    if (field === "vin" && value) {
      value = value.toUpperCase();
      if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(value)) continue;
    }
    if (!value) continue;
    const max =
      field === "ownerReportedIssues"
        ? 4000
        : field === "engineDetails"
          ? 500
          : ["color", "stockNumber", "engineCode"].includes(field)
            ? 40
            : 80;
    if (
      value.length > max ||
      (field === "year" && !/^\d{4}$/.test(value)) ||
      (field === "cylinders" && !/^\d{1,2}$/.test(value))
    )
      continue;
    add(field, value);
  }
  for (const [field, hint] of [
    ["make", firstLineMake],
    ["model", firstLineModel],
    ["year", firstLineYear],
  ] as const) {
    if (!hint || conflicts.has(field)) continue;
    if (fields[field] && comparable(field, fields[field]!) !== comparable(field, hint)) {
      delete fields[field];
      conflicts.add(field);
    } else if (!fields[field]) fields[field] = hint;
  }
  return { fields, conflicts: [...conflicts], features };
}
