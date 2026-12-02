/**
 * Warehouse and distribution (WMS-01…11, phase 6): the stored values of the phase-6 warehouse
 * tables. Request and response schemas are added by the tasks that build each part (6.3–6.5).
 * Stored values: add new ones, never rename one.
 */

/** WMS-01: a warehouse (DC) holds stock but has no tills. */
export const BRANCH_TYPES = ["store", "warehouse"] as const;
export type BranchType = (typeof BRANCH_TYPES)[number];
export const BRANCH_TYPE_LABELS: Readonly<Record<BranchType, string>> = {
  store: "Store",
  warehouse: "Warehouse / distribution centre",
};

/** WMS-03 */
export const PUTAWAY_STATUSES = ["open", "done", "cancelled"] as const;
export type PutawayStatus = (typeof PUTAWAY_STATUSES)[number];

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
export type ReplenishmentStatus = (typeof REPLENISHMENT_STATUSES)[number];
export const REPLENISHMENT_SOURCES = ["auto", "manual"] as const;
export type ReplenishmentSource = (typeof REPLENISHMENT_SOURCES)[number];

/** WMS-05 */
export const PICK_LIST_STATUSES = ["open", "picking", "picked", "packed", "cancelled"] as const;
export type PickListStatus = (typeof PICK_LIST_STATUSES)[number];
export const PICK_LIST_REF_TYPES = ["transfer", "b2b_order", "online_order"] as const;
export type PickListRefType = (typeof PICK_LIST_REF_TYPES)[number];

/** WMS-06/07 */
export const SHIPMENT_STATUSES = [
  "packed",
  "dispatched",
  "received",
  "received_with_discrepancy",
] as const;
export type ShipmentStatus = (typeof SHIPMENT_STATUSES)[number];
export const VEHICLE_TYPES = [
  "van",
  "truck",
  "pickup",
  "motorcycle",
  "rickshaw_van",
  "other",
] as const;
export type VehicleType = (typeof VEHICLE_TYPES)[number];

/** WMS-09 */
export const QUALITY_RESULTS = ["accept", "reject", "quarantine"] as const;
export type QualityResult = (typeof QUALITY_RESULTS)[number];

/** WMS-10: ABC classes for cycle-count plans. */
export const ABC_CLASSES = ["A", "B", "C"] as const;
export type AbcClass = (typeof ABC_CLASSES)[number];

/** WMS-11 / CAT-15 / POS-24 */
export const SERIAL_STATUSES = ["in_stock", "sold", "returned", "scrapped", "in_transit"] as const;
export type SerialStatus = (typeof SERIAL_STATUSES)[number];
