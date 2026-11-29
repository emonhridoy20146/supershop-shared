import type { CartCharge, DiscountKind, PriceSource } from "../pricing/types";

/**
 * Shifts, cash, sales, returns, held carts and manager overrides (POS-01…18, docs/07 §5, §9,
 * §10). Stored values: add new ones, never rename one.
 */

export const SHIFT_STATUSES = ["open", "closed"] as const;
export type ShiftStatus = (typeof SHIFT_STATUSES)[number];

/** Cash movements of a shift (append-only). Signed amounts: money into the drawer is positive. */
export const CASH_MOVEMENT_TYPES = [
  "float",
  "sale",
  "refund",
  "cash_in",
  "cash_out",
  "drop",
  "collection",
  "cod",
  "void",
] as const;
export type CashMovementType = (typeof CASH_MOVEMENT_TYPES)[number];
export const CASH_MOVEMENT_TYPE_LABELS: Readonly<Record<CashMovementType, string>> = {
  float: "Opening float",
  sale: "Cash sale",
  refund: "Cash refund",
  cash_in: "Cash in",
  cash_out: "Cash out",
  drop: "Drop to safe",
  collection: "Credit collection",
  cod: "Cash on delivery",
  void: "Voided sale",
};

export const SALE_STATUSES = ["completed", "voided"] as const;
export type SaleStatus = (typeof SALE_STATUSES)[number];

/** Where the sale was rung up: online through the API, or uploaded later by a desktop terminal. */
export const SALE_ORIGINS = ["online", "offline"] as const;
export type SaleOrigin = (typeof SALE_ORIGINS)[number];

/** How the engine found a line's unit price (every `PriceSource` of the pricing engine). */
export const SALE_PRICE_SOURCES = [
  "base",
  "zone",
  "branch",
  "tier",
  "group",
  "price_list",
  "markdown",
  "override",
  "label",
  "mrp_cap",
] as const satisfies readonly PriceSource[];
export type SalePriceSource = (typeof SALE_PRICE_SOURCES)[number];

/** Where a line discount came from (`DiscountKind`). */
export const SALE_DISCOUNT_KINDS = [
  "promotion",
  "member",
  "coupon",
  "manual",
] as const satisfies readonly DiscountKind[];

export type SaleDiscountKind = (typeof SALE_DISCOUNT_KINDS)[number];

/** Non-item lines of a sale (`CartCharge.type`): home delivery, service, packaging (VAT-22). */
export const SALE_CHARGE_TYPES = [
  "delivery",
  "service",
  "packaging",
] as const satisfies readonly CartCharge["type"][];
export type SaleChargeType = (typeof SALE_CHARGE_TYPES)[number];

/** Every manager approval (PIN), docs/06 §3: what was approved and by whom. */
export const OVERRIDE_TYPES = [
  "discount",
  "price",
  "void",
  "return",
  "return_window",
  "credit_limit",
  "no_sale",
] as const;
export type OverrideType = (typeof OVERRIDE_TYPES)[number];
