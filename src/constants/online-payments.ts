/**
 * Zod-free constants of `schemas/online-payments.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/online-payments.ts` re-exports them.
 */
import { PAYMENT_GATEWAYS } from "../schemas/integrations";
import type {
  OrderOnlinePaymentStatus,
  PaymentConfirmation,
  PaymentIntentProvider,
  PaymentRefundReason,
  PaymentRefundStatus,
  PaymentSettlementStatus,
  SettlementLineMatch,
} from "../schemas/online-payments";

/** Who takes the money: a gateway, or the acquirer behind a Bangla QR. */
export const PAYMENT_INTENT_PROVIDERS = [...PAYMENT_GATEWAYS, "bangla_qr"] as const;

export const PAYMENT_INTENT_PROVIDER_LABELS: Readonly<Record<PaymentIntentProvider, string>> = {
  bkash: "bKash",
  nagad: "Nagad",
  sslcommerz: "SSLCOMMERZ",
  bangla_qr: "Bangla QR",
};

/**
 * What the money is for: a bill at the counter, an online order paid at checkout, or a credit
 * customer's dues paid from far away (CRD-19, D-201).
 */
export const PAYMENT_INTENT_PURPOSES = [
  "pos_sale",
  "online_order",
  "credit_repayment",
  // ONL-30 (D-210): cash on delivery paid by Bangla QR at the door.
  "order_cod",
] as const;

/** How a payment was found paid: the provider told us, we asked it, or a cashier confirmed it. */
export const PAYMENT_CONFIRMATIONS = ["callback", "provider_query", "manual"] as const;

export const PAYMENT_CONFIRMATION_LABELS: Readonly<Record<PaymentConfirmation, string>> = {
  callback: "Confirmed by the provider",
  provider_query: "Checked with the provider",
  manual: "Confirmed by the cashier",
};

export const PAYMENT_REFUND_STATUSES = ["requested", "processing", "succeeded", "failed"] as const;

export const PAYMENT_REFUND_STATUS_LABELS: Readonly<Record<PaymentRefundStatus, string>> = {
  requested: "Waiting to be sent",
  processing: "Sent, waiting for the gateway",
  succeeded: "Refunded",
  failed: "Failed",
};

/**
 * Why money goes back: the order was cancelled, it was billed for less than was paid, goods of
 * the order's sale came back, the customer paid twice, or staff refunded an unused payment.
 */
export const PAYMENT_REFUND_REASONS = [
  "order_cancelled",
  "order_adjusted",
  "sale_return",
  "duplicate",
  "wrong_amount",
  "manual",
  // CRD-19 (D-201): a repayment larger than the dues when it arrived.
  "overpaid",
] as const;

export const PAYMENT_REFUND_REASON_LABELS: Readonly<Record<PaymentRefundReason, string>> = {
  order_cancelled: "Order cancelled",
  order_adjusted: "Billed for less than paid",
  sale_return: "Goods returned",
  duplicate: "Paid twice",
  wrong_amount: "Paid a different amount than asked",
  manual: "Refunded by staff",
  overpaid: "Paid more than was owed",
};

// Payment links by SMS or WhatsApp (PAY-12, D-204) ------------------------------------------------

/** How a pay link reaches the payer: tried in order until one sends. */
export const PAY_LINK_CHANNELS = ["whatsapp", "sms"] as const;

/** The most a pay-by time can be pushed out at once. */
export const MAX_PAY_LINK_EXTEND_MINUTES = 1440;

/** Where an order paid online stands (ONL-14). */
/** `held`: ONL-23 (D-206) — the gateway holds the amount; what is picked is taken at packing. */
export const ORDER_ONLINE_PAYMENT_STATUSES = [
  "awaiting",
  "held",
  "paid",
  "expired",
  "cancelled",
] as const;

export const ORDER_ONLINE_PAYMENT_STATUS_LABELS: Readonly<
  Record<OrderOnlinePaymentStatus, string>
> = {
  awaiting: "Waiting for payment",
  held: "Amount held",
  paid: "Paid online",
  expired: "Not paid in time",
  cancelled: "Cancelled",
};

// Settlements (PAY-07) --------------------------------------------------------------------------

export const PAYMENT_SETTLEMENT_STATUSES = ["draft", "posted", "cancelled"] as const;

export const PAYMENT_SETTLEMENT_STATUS_LABELS: Readonly<Record<PaymentSettlementStatus, string>> = {
  draft: "Draft",
  posted: "Posted",
  cancelled: "Cancelled",
};

/** How a settlement line matched our records. */
export const SETTLEMENT_LINE_MATCHES = [
  "payment",
  "refund",
  "unmatched",
  "amount_mismatch",
  "duplicate",
  // PAY-11 (D-203)
  "outlet_mismatch",
  "dispute",
] as const;

export const SETTLEMENT_LINE_MATCH_LABELS: Readonly<Record<SettlementLineMatch, string>> = {
  payment: "Payment matched",
  refund: "Refund matched",
  unmatched: "Not found in our records",
  amount_mismatch: "Amount differs",
  duplicate: "Already settled",
  outlet_mismatch: "Paid to another outlet",
  dispute: "Dispute debit matched",
};
