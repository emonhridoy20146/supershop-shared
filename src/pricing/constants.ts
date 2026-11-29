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
] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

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
};

/** Mobile financial services: paid with a transaction id (POS-05). */
export const MFS_PAYMENT_METHODS = [
  "bkash",
  "nagad",
  "rocket",
] as const satisfies readonly PaymentMethod[];

export const SALE_CHANNELS = ["pos", "online"] as const;
export type SaleChannel = (typeof SALE_CHANNELS)[number];

export function isPaymentMethod(value: unknown): value is PaymentMethod {
  return typeof value === "string" && (PAYMENT_METHODS as readonly string[]).includes(value);
}
