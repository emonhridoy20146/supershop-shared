/**
 * Zod-free constants of `schemas/inventory.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/inventory.ts` re-exports them.
 */
import type {
  AdjustmentReason,
  DestructionMethod,
  DestructionReason,
  LocationType,
  StockMovementType,
} from "../schemas/inventory";

/** `quarantine` (WMS-09) holds goods that failed or await a quality check; never sellable. */
export const LOCATION_TYPES = ["floor", "backroom", "damaged", "quarantine"] as const;

export const LOCATION_TYPE_LABELS: Readonly<Record<LocationType, string>> = {
  floor: "Sales floor",
  backroom: "Backroom",
  damaged: "Damaged goods",
  quarantine: "Quarantine",
};

export const STOCK_MOVEMENT_TYPES = [
  "opening",
  "purchase",
  "purchase_return",
  "sale",
  "sale_return",
  "transfer_out",
  "transfer_in",
  "adjustment",
  "count",
  "repack_out",
  "repack_in",
  "relocation",
  "destruction",
  "production_out",
  "production_in",
] as const;

export const STOCK_MOVEMENT_TYPE_LABELS: Readonly<Record<StockMovementType, string>> = {
  opening: "Opening stock",
  purchase: "Goods receipt",
  purchase_return: "Return to supplier",
  sale: "Sale",
  sale_return: "Sales return",
  transfer_out: "Transfer out",
  transfer_in: "Transfer in",
  adjustment: "Adjustment",
  count: "Stock count",
  repack_out: "Repacked (used)",
  repack_in: "Repacked (made)",
  relocation: "Moved between locations",
  destruction: "Destroyed",
  production_out: "Used in production",
  production_in: "Produced",
};

export const ADJUSTMENT_REASONS = [
  "damage",
  "theft",
  "expiry",
  "sample",
  "own_use",
  "found",
  "transit_loss",
  "other",
] as const;

export const ADJUSTMENT_REASON_LABELS: Readonly<Record<AdjustmentReason, string>> = {
  damage: "Damage",
  theft: "Theft",
  expiry: "Expired",
  sample: "Sample / tasting",
  own_use: "Own use",
  found: "Found",
  transit_loss: "Short on transfer receipt",
  other: "Other",
};

/** Losses take stock out, `found` brings it in, `other` may do either. */
export const ADJUSTMENT_REASON_DIRECTION: Readonly<
  Record<AdjustmentReason, "out" | "in" | "either">
> = {
  damage: "out",
  theft: "out",
  expiry: "out",
  sample: "out",
  own_use: "out",
  found: "in",
  transit_loss: "out",
  other: "either",
};

export function adjustmentDirectionIssue(
  reason: AdjustmentReason,
  qtyMilli: number,
): string | null {
  const direction = ADJUSTMENT_REASON_DIRECTION[reason];
  if (direction === "out" && qtyMilli > 0) return "This reason only takes stock out";
  if (direction === "in" && qtyMilli < 0) return "This reason only brings stock in";
  return null;
}

export const ADJUSTMENT_STATUSES = ["draft", "pending", "posted", "rejected"] as const;

export const TRANSFER_STATUSES = ["requested", "dispatched", "received", "cancelled"] as const;

export const STOCK_COUNT_TYPES = ["full", "cycle"] as const;

export const STOCK_COUNT_STATUSES = ["open", "review", "posted", "cancelled"] as const;

/** What posting does with lines nobody counted: leave them (`skip`) or count them as zero. */
export const UNCOUNTED_POLICIES = ["skip", "zero"] as const;

// ---------------------------------------------------------------------------------------------
// Destruction register (INV-12): expired and unsafe goods destroyed, witnessed and approved

export const DESTRUCTION_STATUSES = ["draft", "posted", "rejected"] as const;

export const DESTRUCTION_REASONS = ["expired", "damaged", "recalled", "unsafe", "other"] as const;

export const DESTRUCTION_REASON_LABELS: Readonly<Record<DestructionReason, string>> = {
  expired: "Expired",
  damaged: "Damaged beyond sale",
  recalled: "Recalled by the maker or an authority",
  unsafe: "Unsafe for consumption",
  other: "Other",
};

export const DESTRUCTION_METHODS = [
  "incineration",
  "burial",
  "chemical",
  "crushing",
  "authority",
  "other",
] as const;

export const DESTRUCTION_METHOD_LABELS: Readonly<Record<DestructionMethod, string>> = {
  incineration: "Incineration",
  burial: "Burial",
  chemical: "Chemical treatment",
  crushing: "Crushing / denaturing",
  authority: "Handed to the authority or a licensed contractor",
  other: "Other",
};
