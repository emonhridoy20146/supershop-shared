/**
 * Zod-free constants of `schemas/sales.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/sales.ts` re-exports them.
 */
import { paisa, type Paisa } from "../money";
import type { CartCharge, DiscountKind, PriceSource } from "../pricing/types";
import type { CashMovementType, ChangeCreditTarget, OverrideType } from "../schemas/sales";

/**
 * Shifts, cash, sales, returns, held carts and manager overrides (POS-01…18, docs/07 §5, §9,
 * §10). Stored values: add new ones, never rename one.
 */

export const SHIFT_STATUSES = ["open", "closed"] as const;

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
  // MKT-05/06 (D-169)
  "gift_card",
  "wallet_topup",
  "wallet_withdraw",
] as const;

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
  gift_card: "Gift card sold",
  wallet_topup: "Wallet top-up",
  wallet_withdraw: "Paid out of a wallet",
};

export const SALE_STATUSES = ["completed", "voided"] as const;

/** Where the sale was rung up: online through the API, or uploaded later by a desktop terminal. */
export const SALE_ORIGINS = ["online", "offline"] as const;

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

/** Where a line discount came from (`DiscountKind`). */
export const SALE_DISCOUNT_KINDS = [
  "promotion",
  "member",
  "coupon",
  "manual",
] as const satisfies readonly DiscountKind[];

/** Non-item lines of a sale (`CartCharge.type`): home delivery, service, packaging (VAT-22). */
export const SALE_CHARGE_TYPES = [
  "delivery",
  "service",
  "packaging",
] as const satisfies readonly CartCharge["type"][];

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

/**
 * Where refunded money goes (docs/07 §9.4, D-060): cash from the drawer, store credit, or (MFS,
 * card and bank payments only, D-159) back by the original method — sent by staff from the
 * merchant account, so it comes out of that method's clearing account.
 */
export const REFUND_CHANNELS = ["cash", "store_credit", "original_method"] as const;

/**
 * Every channel a refund is recorded under. `cod`: the cash on delivery still to collect is
 * reduced (an online order that comes back before it is paid, D-122); `gift_card`: put back on
 * the gift cards the sale was paid with (D-169). Neither is chosen by a client.
 */
export const REFUND_CHANNEL_VALUES = [...REFUND_CHANNELS, "cod", "gift_card"] as const;

// ---------------------------------------------------------------------------------------------
// Shifts and the cash drawer (POS-11, POS-12, docs/07 §10)

/** Bangladeshi notes and coins in the drawer, in paisa (৳1,000 … ৳1). */
export const CASH_DENOMINATIONS_PAISA = [
  100_000, 50_000, 20_000, 10_000, 5000, 2000, 1000, 500, 200, 100,
] as const;

/** The cash a denomination count adds up to. */
export function denominationTotal(counts: Readonly<Record<string, number>>): Paisa {
  let total = 0n;
  for (const [key, count] of Object.entries(counts)) {
    const value = CASH_DENOMINATIONS_PAISA.find((candidate) => String(candidate / 100) === key);
    if (value === undefined) throw new RangeError(`unknown denomination: ${key}`);
    if (!Number.isSafeInteger(count) || count < 0)
      throw new RangeError(`invalid count for ৳${key}`);
    total += BigInt(value) * BigInt(count);
  }
  if (total > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError("cash total too large");
  return paisa(Number(total));
}

/** Movements a cashier records by hand; sales, refunds and collections are written by them. */
export const MANUAL_CASH_MOVEMENT_TYPES = ["cash_in", "cash_out", "drop"] as const;

// ---------------------------------------------------------------------------------------------
// Manager approvals by PIN (PRC-06, CRD-04, POS-10, docs/06 §3)

/** The permission an approver needs for each kind of approval. */
export const OVERRIDE_PERMISSIONS = {
  discount: "override.discount",
  price: "override.price",
  void: "override.void",
  return: "override.return",
  return_window: "override.return",
  credit_limit: "override.credit_limit",
  no_sale: "override.no_sale",
} as const satisfies Readonly<Record<OverrideType, string>>;

/** An approval is used by the action it was given for within this time, or it lapses. */
export const OVERRIDE_TTL_MINUTES = 5;

// ---------------------------------------------------------------------------------------------
// Sales (task 3.9, POS-01…06, 15, 16, 18, VAT-01, 06, 07)

export const MAX_SALE_LINES = 500;

/**
 * POS-27 (D-195): change the counter cannot give back in coins, credited to the customer's wallet
 * or as loyalty points instead.
 */
export const CHANGE_CREDIT_TARGETS = ["wallet", "points"] as const;

export const CHANGE_CREDIT_TARGET_LABELS: Readonly<Record<ChangeCreditTarget, string>> = {
  wallet: "Wallet",
  points: "Loyalty points",
};

// ---------------------------------------------------------------------------------------------
// Counter activity (POS-02, POS-21): bills cancelled before payment and removed lines

/** RPT-06: `drawer_opened` is a no-sale opening of the cash drawer (it has no lines). */
export const POS_EVENT_TYPES = ["bill_cancelled", "line_removed", "drawer_opened"] as const;
