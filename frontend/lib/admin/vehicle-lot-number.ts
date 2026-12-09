/** Create a stable reference before review and retain it for retry/reconciliation. */
export function newVehicleLotNumber(): string {
  return `LOT-${crypto.randomUUID().toUpperCase()}`;
}
