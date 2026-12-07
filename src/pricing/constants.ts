/**
 * Payment methods and sale channels used by the pricing engine, promotions (tender conditions,
 * PRC-14) and sales. Stored values: add new ones, never rename one.
 */

export const PAYMENT_METHODS = [
  "cash",
  "bkash",
  "nagad",
  "rocket",
  "card",
  "bangla_qr",
  "bank",
  "credit",
  "points",
  "store_credit",
  "gift_card",
  "bank_points",
  /** ONL-07/08: an online order packed as a sale, paid to the rider at the door. */
  "cod",
  /** ONL-14 (D-170): an online order paid at checkout through a gateway. */
  "online",
] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

/** Methods a counter (POS) may take: cash on delivery and gateway prepayments belong to online orders only. */
export const COUNTER_PAYMENT_METHODS = PAYMENT_METHODS.filter(
  (method): method is Exclude<PaymentMethod, "cod" | "online"> =>
    method !== "cod" && method !== "online",
);

export const PAYMENT_METHOD_LABELS: Readonly<Record<PaymentMethod, string>> = {
  cash: "Cash",
  bkash: "bKash",
  nagad: "Nagad",
  rocket: "Rocket",
  card: "Card",
  bangla_qr: "Bangla QR",
  bank: "Bank transfer",
  credit: "Credit (baki)",
  points: "Loyalty points",
  store_credit: "Store credit / wallet",
  gift_card: "Gift card",
  bank_points: "Bank reward points",
  cod: "Cash on delivery",
  online: "Paid online",
};

/** Mobile financial services: paid with a transaction id (POS-05). */
export const MFS_PAYMENT_METHODS = [
  "bkash",
  "nagad",
  "rocket",
] as const satisfies readonly PaymentMethod[];

export const SALE_CHANNELS = ["pos", "online", "b2b"] as const;
export type SaleChannel = (typeof SALE_CHANNELS)[number];

export function isPaymentMethod(value: unknown): value is PaymentMethod {
  return typeof value === "string" && (PAYMENT_METHODS as readonly string[]).includes(value);
}
