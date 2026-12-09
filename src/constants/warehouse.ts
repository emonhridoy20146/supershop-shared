/**
 * Zod-free constants of `schemas/warehouse.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/warehouse.ts` re-exports them.
 */
import type { BranchType } from "../schemas/warehouse";

/** WMS-01: a warehouse (DC) holds stock but has no tills. */
export const BRANCH_TYPES = ["store", "warehouse"] as const;

export const BRANCH_TYPE_LABELS: Readonly<Record<BranchType, string>> = {
  store: "Store",
  warehouse: "Warehouse / distribution centre",
};

/** WMS-03 */
export const PUTAWAY_STATUSES = ["open", "done", "cancelled"] as const;

/** WMS-04 */
export const REPLENISHMENT_STATUSES = [
  "draft",
  "requested",
  "approved",
  "picking",
  "dispatched",
  "received",
  "rejected",
  "cancelled",
] as const;

export const REPLENISHMENT_SOURCES = ["auto", "manual"] as const;

/** WMS-05 */
export const PICK_LIST_STATUSES = ["open", "picking", "picked", "packed", "cancelled"] as const;

export const PICK_LIST_REF_TYPES = ["transfer", "b2b_order", "online_order"] as const;

/** WMS-06/07 */
export const SHIPMENT_STATUSES = [
  "packed",
  "dispatched",
  "received",
  "received_with_discrepancy",
] as const;

export const VEHICLE_TYPES = [
  "van",
  "truck",
  "pickup",
  "motorcycle",
  "rickshaw_van",
  "other",
] as const;

/** WMS-09 */
export const QUALITY_RESULTS = ["accept", "reject", "quarantine"] as const;

/** WMS-10: ABC classes for cycle-count plans. */
export const ABC_CLASSES = ["A", "B", "C"] as const;

/** WMS-11 / CAT-15 / POS-24 */
/** `supplier_returned`: sent back to the supplier on a purchase return (D-159, Q-SER1). */
export const SERIAL_STATUSES = [
  "in_stock",
  "sold",
  "returned",
  "scrapped",
  "in_transit",
  "supplier_returned",
] as const;

/** Most bins one generate call may create. */
export const MAX_GENERATED_BINS = 500;

/** The code `generateBinsBodySchema` gives one bin. */
export function generatedBinCode(zone: string, aisle: number, rack: number, shelf: number) {
  const two = (value: number) => String(value).padStart(2, "0");
  return `${zone}-${two(aisle)}-${two(rack)}-${shelf}`;
}

export const QUARANTINE_RELEASE_TO = ["stock", "damaged"] as const;

export const PUTAWAY_SUGGESTION_REASONS = ["same_product", "category_zone", "empty_bin"] as const;

export const SERIAL_EVENTS = [
  "received",
  "registered",
  "sold",
  "returned",
  "restocked",
  "moved",
  "corrected",
  "scrapped",
  "dispatched",
  "supplier_returned",
  // SVC-04 (D-182): warranty service
  "service_in",
  "service_out",
  "replaced",
] as const;
