/**
 * Payment gateways, couriers and messaging (INT-01…04, 11, PAY-07, phase 7): the stored values
 * of the provider, payment-intent, courier and message tables. Request and response schemas are
 * added by tasks 7.5, 7.8 and 7.9. Stored values: add new ones, never rename one.
 */

/** INT-01 */
export const PAYMENT_GATEWAYS = ["bkash", "nagad", "sslcommerz"] as const;
export type PaymentGateway = (typeof PAYMENT_GATEWAYS)[number];
export const PAYMENT_GATEWAY_LABELS: Readonly<Record<PaymentGateway, string>> = {
  bkash: "bKash",
  nagad: "Nagad",
  sslcommerz: "SSLCOMMERZ",
};

export const PAYMENT_INTENT_STATUSES = [
  "created",
  "pending",
  /** ONL-23 (D-206): the amount is held on the customer's account, not yet taken. */
  "authorized",
  "paid",
  "failed",
  "cancelled",
  "expired",
  "refunded",
  "partially_refunded",
] as const;
export type PaymentIntentStatus = (typeof PAYMENT_INTENT_STATUSES)[number];
export const PAYMENT_INTENT_STATUS_LABELS: Readonly<Record<PaymentIntentStatus, string>> = {
  created: "Created",
  pending: "Waiting for the customer",
  authorized: "Amount held",
  paid: "Paid",
  failed: "Failed",
  cancelled: "Cancelled",
  expired: "Expired",
  refunded: "Refunded",
  partially_refunded: "Partly refunded",
};

/** INT-03 */
export const COURIER_PROVIDERS = ["pathao", "steadfast", "redx", "paperfly", "ecourier"] as const;
export type CourierProvider = (typeof COURIER_PROVIDERS)[number];
export const COURIER_PROVIDER_LABELS: Readonly<Record<CourierProvider, string>> = {
  pathao: "Pathao",
  steadfast: "Steadfast",
  redx: "RedX",
  paperfly: "Paperfly",
  ecourier: "eCourier",
};
export const COURIER_BOOKING_STATUSES = [
  "requested",
  "booked",
  "picked_up",
  "in_transit",
  "delivered",
  "returned",
  "cancelled",
  "failed",
] as const;
export type CourierBookingStatus = (typeof COURIER_BOOKING_STATUSES)[number];

/** INT-04: one message log for every channel. */
export const MESSAGE_CHANNELS = ["sms", "email", "push", "whatsapp"] as const;
export type MessageChannel = (typeof MESSAGE_CHANNELS)[number];
export const MESSAGE_CHANNEL_LABELS: Readonly<Record<MessageChannel, string>> = {
  sms: "SMS",
  email: "Email",
  push: "Push notification",
  whatsapp: "WhatsApp",
};
/** `skipped`: not sent on purpose (no consent, channel not set up, budget used up) — D-166. */
export const MESSAGE_STATUSES = [
  "queued",
  "sent",
  "delivered",
  "read",
  "failed",
  "skipped",
] as const;
export type MessageStatus = (typeof MESSAGE_STATUSES)[number];
