/**
 * Zod-free constants of `schemas/store.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/store.ts` re-exports them.
 */
import type { StoreHomeSectionKey } from "../schemas/store";

export const STORE_STOCK_STATES = ["in_stock", "low", "out"] as const;

export const STORE_PRODUCT_SORTS = ["name", "price", "-price", "newest"] as const;

/** Why an order cannot be placed as it is. Stored values. */
export const CHECKOUT_PROBLEMS = [
  "branch_offline",
  "empty_cart",
  "unavailable",
  "out_of_stock",
  "zone_not_served",
  "below_minimum",
  "pickup_unavailable",
  "slot_required",
  "slot_closed",
  "slot_full",
  "credit_not_allowed",
  "pricing",
  /** ONL-21: the zone does not offer that speed. */
  "speed_unavailable",
  /** ONL-14: the branch takes no online payment (no gateway set up). */
  "online_payment_unavailable",
  /** ONL-18: no courier ships for this branch, or the address is inside a delivery zone. */
  "courier_unavailable",
  /** CAT-23 (D-190): an item may not be shipped by courier (liquid, glass, chilled, frozen). */
  "courier_unsafe",
] as const;

// ---------------------------------------------------------------------------------------------
// ONL-12: orders keyed by staff (phone, WhatsApp, Facebook); ONL-09: the customer's orders

export const STAFF_ORDER_SOURCES = ["phone", "whatsapp", "facebook"] as const;

export const STORE_HOME_SECTIONS = ["buy_again", "for_you", "popular", "featured"] as const;

export const STORE_HOME_SECTION_TITLES: Readonly<Record<StoreHomeSectionKey, string>> = {
  buy_again: "Buy again",
  for_you: "Picked for you",
  popular: "Popular at this shop",
  featured: "Featured",
};
