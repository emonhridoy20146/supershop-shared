/**
 * Online payments (task 7.8, INT-01, INT-02, PAY-07, ONL-14, POS-25, D-170): payment intents
 * through a gateway (bKash tokenized checkout, Nagad, SSLCOMMERZ) or a dynamic Bangla QR shown
 * at the counter, the refunds sent back through the gateway, and the gateway's settlements.
 * Stored values: add new ones, never rename one.
 */
import { z } from "zod";
import {
  bdMobileSchema,
  dateRangeQueryShape,
  idSchema,
  isOrderedDateRange,
  listQuerySchema,
  nullableTextSchema,
  ORDERED_RANGE_ERROR,
  businessDateSchema,
  positivePaisaSchema,
  textSchema,
} from "./common";
import {
  PAYMENT_GATEWAYS,
  PAYMENT_INTENT_STATUSES,
  type PaymentGateway,
  type PaymentIntentStatus,
} from "./integrations";

/** Length limits of the stored texts (EMVCo field sizes and our columns). */
const GUID_MAX = 32;
const EMV_TEXT_MAX = 25;
const EMV_CITY_MAX = 15;
const REASON_MAX = 200;
const NOTE_MAX = 500;
const REFERENCE_MAX = 40;
const PROVIDER_ID_MAX = 60;
const STATUS_MAX = 30;
const MAX_LINE_PAISA = 100_000_000_000;
const MAX_SETTLEMENT_LINES = 5000;

/**
 * Merchant account template tag: "26"–"51". Matches "26", "51"; rejects "25", "52".
 * https://regex101.com/?regex=%5E(2%5B6-9%5D%7C%5B34%5D%5Cd%7C5%5B01%5D)%24&testString=26%0A51%0A25
 */
const EMV_TAG_PATTERN = /^(2[6-9]|[34]\d|5[01])$/;
/**
 * Up to 25 letters or digits. Matches "M12345"; rejects "M-1".
 * https://regex101.com/?regex=%5E%5B0-9A-Za-z%5D%7B1%2C25%7D%24&testString=M12345%0AM-1
 */
const MERCHANT_ID_PATTERN = /^[0-9A-Za-z]{1,25}$/;
/**
 * Four digits. Matches "5411"; rejects "541".
 * https://regex101.com/?regex=%5E%5Cd%7B4%7D%24&testString=5411%0A541
 */
const MCC_PATTERN = /^\d{4}$/;
/**
 * 4–40 capitals, digits or dashes. Matches "9BC4XK2L7Q"; rejects "AB" and "A B C D".
 * https://regex101.com/?regex=%5E%5B0-9A-Z-%5D%7B4%2C40%7D%24&testString=9BC4XK2L7Q%0AAB
 */
const TRANSACTION_ID_PATTERN = /^[0-9A-Z-]{4,40}$/;
/**
 * Up to 25 letters, digits or dashes. Matches "B-2026-0001"; rejects "B 1".
 * https://regex101.com/?regex=%5E%5B0-9A-Za-z-%5D%7B1%2C25%7D%24&testString=B-2026-0001%0AB%201
 */
const BILL_REF_PATTERN = /^[0-9A-Za-z-]{1,25}$/;
/**
 * A decimal taka amount with up to 2 decimals. Matches "150", "150.5"; rejects "1,500".
 * https://regex101.com/?regex=%5E%5Cd%2B(%5C.%5Cd%7B1%2C2%7D)%3F%24&testString=150%0A150.5%0A1%2C500
 */
const TAKA_AMOUNT_PATTERN = /^\d+(\.\d{1,2})?$/;
/**
 * Whole paisa in a form field, maybe negative. Matches "-1500", "250000"; rejects "12.5".
 * https://regex101.com/?regex=%5E-%3F%5Cd%7B1%2C15%7D%24&testString=-1500%0A12.5
 */
const WHOLE_PAISA_PATTERN = /^-?\d{1,15}$/;

/** Who takes the money: a gateway, or the acquirer behind a Bangla QR. */
export const PAYMENT_INTENT_PROVIDERS = [...PAYMENT_GATEWAYS, "bangla_qr"] as const;
export type PaymentIntentProvider = (typeof PAYMENT_INTENT_PROVIDERS)[number];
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
export type PaymentIntentPurpose = (typeof PAYMENT_INTENT_PURPOSES)[number];

/** How a payment was found paid: the provider told us, we asked it, or a cashier confirmed it. */
export const PAYMENT_CONFIRMATIONS = ["callback", "provider_query", "manual"] as const;
export type PaymentConfirmation = (typeof PAYMENT_CONFIRMATIONS)[number];
export const PAYMENT_CONFIRMATION_LABELS: Readonly<Record<PaymentConfirmation, string>> = {
  callback: "Confirmed by the provider",
  provider_query: "Checked with the provider",
  manual: "Confirmed by the cashier",
};

export const PAYMENT_REFUND_STATUSES = ["requested", "processing", "succeeded", "failed"] as const;
export type PaymentRefundStatus = (typeof PAYMENT_REFUND_STATUSES)[number];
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
export type PaymentRefundReason = (typeof PAYMENT_REFUND_REASONS)[number];
export const PAYMENT_REFUND_REASON_LABELS: Readonly<Record<PaymentRefundReason, string>> = {
  order_cancelled: "Order cancelled",
  order_adjusted: "Billed for less than paid",
  sale_return: "Goods returned",
  duplicate: "Paid twice",
  wrong_amount: "Paid a different amount than asked",
  manual: "Refunded by staff",
  overpaid: "Paid more than was owed",
};

/** The Bangla QR merchant account a branch's dynamic QR codes pay into (INT-02). */
export const banglaQrMerchantSchema = z.strictObject({
  /** The acquirer's merchant account template tag, "26"–"51". */
  tag: z.string().regex(EMV_TAG_PATTERN, { error: "A tag from 26 to 51" }),
  /** The acquirer's globally unique identifier (reverse domain or AID). */
  guid: z.string().trim().min(1).max(GUID_MAX),
  merchantId: z.string().trim().regex(MERCHANT_ID_PATTERN, { error: "Up to 25 letters or digits" }),
  mcc: z.string().regex(MCC_PATTERN, { error: "Four digits" }),
  merchantName: z.string().trim().min(1).max(EMV_TEXT_MAX),
  city: z.string().trim().min(1).max(EMV_CITY_MAX),
  /**
   * The acquirer calls our webhook when the customer pays. Off: the cashier confirms each payment
   * with the transaction id the customer's app shows.
   */
  callback: z.boolean(),
  /**
   * PAY-11 (D-203): the acquirer's sub-merchant (outlet) id under a central merchant account.
   * Written in the QR's merchant account (sub-field 02) and as its store label (62-03), kept on
   * each payment, and checked against the outlet column of the acquirer's settlement file.
   */
  subMerchantId: z
    .string()
    .trim()
    .regex(MERCHANT_ID_PATTERN, { error: "Up to 25 letters or digits" })
    .nullable()
    .default(null),
});
export type BanglaQrMerchant = z.output<typeof banglaQrMerchantSchema>;

/** The gateway transaction or QR payment reference: what the customer's app shows. */
export const transactionIdSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(TRANSACTION_ID_PATTERN, { error: "4–40 letters, digits or dashes" });

// POS: dynamic Bangla QR (POS-25, INT-02) ------------------------------------------------------

/** ONL-30 (D-210): the rider shows a Bangla QR for the cash on delivery (all of it by default). */
export const createDoorQrBodySchema = z.strictObject({
  /** Client id (UUIDv7): a retried request returns the same QR. */
  id: idSchema,
  /** Part of the cash due (the rest is paid in cash); omit for all of it. */
  amountPaisa: positivePaisaSchema.optional(),
});

export const createQrIntentBodySchema = z.strictObject({
  /** Client id (UUIDv7): a retried request returns the same QR. */
  id: idSchema,
  terminalId: idSchema,
  amountPaisa: positivePaisaSchema,
  /** The bill being paid, as the counter knows it (shown to the payer). */
  billRef: z
    .string()
    .trim()
    .regex(BILL_REF_PATTERN, { error: "Up to 25 letters, digits or dashes" })
    .nullable()
    .default(null),
});

export const confirmQrIntentBodySchema = z.strictObject({
  transactionId: transactionIdSchema,
});

export const cancelPaymentIntentBodySchema = z.strictObject({
  reason: nullableTextSchema(REASON_MAX).default(null),
});

/** What the acquirer posts to our webhook when a Bangla QR is paid (signed, D-170). */
export const banglaQrCallbackSchema = z.object({
  /** The intent reference printed in the QR (field 62-05). */
  reference: z.string().min(1).max(REFERENCE_MAX),
  amount: z.string().regex(TAKA_AMOUNT_PATTERN),
  transactionId: z.string().min(1).max(PROVIDER_ID_MAX),
  status: z.string().min(1).max(STATUS_MAX),
  paidAt: z.string().max(REFERENCE_MAX).optional(),
});

// Online checkout (ONL-14, INT-01) -------------------------------------------------------------

/** The customer starts (or retries) paying an order that is waiting for its online payment. */
export const startOrderPaymentBodySchema = z.strictObject({
  gateway: z.enum(PAYMENT_GATEWAYS),
});

// Payment links by SMS or WhatsApp (PAY-12, D-204) ------------------------------------------------

/** How a pay link reaches the payer: tried in order until one sends. */
export const PAY_LINK_CHANNELS = ["whatsapp", "sms"] as const;
export type PayLinkChannel = (typeof PAY_LINK_CHANNELS)[number];
/** The most a pay-by time can be pushed out at once. */
export const MAX_PAY_LINK_EXTEND_MINUTES = 1440;

export const payLinkChannelsSchema = z
  .array(z.enum(PAY_LINK_CHANNELS))
  .min(1)
  .max(PAY_LINK_CHANNELS.length)
  .refine((channels) => new Set(channels).size === channels.length, {
    error: "Name each channel once",
  });

/**
 * Staff send (or send again) an order's pay link: phone and agent orders. The payer may be
 * someone other than the order's contact (an agent's customer, a relative abroad).
 */
export const sendOrderPayLinkBodySchema = z.strictObject({
  /** The branch's `payments.payLinkChannels` when left out. */
  channels: payLinkChannelsSchema.optional(),
  /** Another payer's mobile number; else the order's contact number. */
  phone: bdMobileSchema.optional(),
  /** Gives the payer more time: the pay-by time becomes at least now + this. */
  extendMinutes: z.int().min(1).max(MAX_PAY_LINK_EXTEND_MINUTES).optional(),
});

export interface OrderPayLinkSentDto {
  readonly orderId: string;
  readonly payUrl: string;
  readonly payBy: string | null;
  /** The channel that sent it; null when none did. */
  readonly channel: PayLinkChannel | null;
  /** The masked number it went to. */
  readonly to: string;
  readonly attempts: readonly { readonly channel: PayLinkChannel; readonly status: string }[];
}

export const refundPaymentIntentBodySchema = z.strictObject({
  /** Client id (UUIDv7) of the refund: a retried request is not sent twice. */
  id: idSchema,
  amountPaisa: positivePaisaSchema,
  reason: textSchema(REASON_MAX),
});

export const paymentIntentListQuerySchema = listQuerySchema({
  sort: ["createdAt", "amountPaisa", "paidAt"],
  defaultSort: "-createdAt",
  filters: {
    branchId: idSchema.optional(),
    provider: z.enum(PAYMENT_INTENT_PROVIDERS).optional(),
    purpose: z.enum(PAYMENT_INTENT_PURPOSES).optional(),
    status: z.enum(PAYMENT_INTENT_STATUSES).optional(),
    orderId: idSchema.optional(),
    /** The customer's own payments (credit repayments, auto-debit charges, orders). */
    customerId: idSchema.optional(),
    /** Paid but not yet found in a gateway settlement (PAY-07). */
    unsettled: z.enum(["true", "false"]).optional(),
    ...dateRangeQueryShape,
  },
}).refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

export const paymentRefundListQuerySchema = listQuerySchema({
  sort: ["createdAt", "amountPaisa"],
  defaultSort: "-createdAt",
  filters: {
    branchId: idSchema.optional(),
    provider: z.enum(PAYMENT_GATEWAYS).optional(),
    status: z.enum(PAYMENT_REFUND_STATUSES).optional(),
    reason: z.enum(PAYMENT_REFUND_REASONS).optional(),
    intentId: idSchema.optional(),
    ...dateRangeQueryShape,
  },
}).refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

export interface PaymentRefundDto {
  readonly id: string;
  readonly intentId: string;
  readonly provider: PaymentIntentProvider;
  readonly branch: { readonly id: string; readonly code: string; readonly name: string } | null;
  readonly order: { readonly id: string; readonly number: string } | null;
  readonly amountPaisa: number;
  readonly reason: PaymentRefundReason;
  readonly note: string | null;
  readonly status: PaymentRefundStatus;
  readonly providerRef: string | null;
  readonly attempts: number;
  /** Why the gateway refused or could not be reached (no keys or customer data). */
  readonly lastError: string | null;
  readonly saleReturnId: string | null;
  readonly requestedBy: { readonly id: string; readonly name: string } | null;
  readonly createdAt: string;
  readonly completedAt: string | null;
}

export interface PaymentIntentDto {
  readonly id: string;
  readonly provider: PaymentIntentProvider;
  readonly purpose: PaymentIntentPurpose;
  readonly branch: { readonly id: string; readonly code: string; readonly name: string } | null;
  readonly terminalId: string | null;
  readonly order: { readonly id: string; readonly number: string } | null;
  readonly saleId: string | null;
  readonly amountPaisa: number;
  /** Used by the order's sale (online orders) or the bill (POS). */
  readonly appliedPaisa: number;
  /** Refunded or being refunded through the gateway. */
  readonly refundedPaisa: number;
  /**
   * ONL-23 (D-206): a pre-authorisation — the amount held, when it was held and when what was
   * not taken was released. `amountPaisa` is what was taken (the hold until then).
   */
  readonly authorizedPaisa: number | null;
  readonly authorizedAt: string | null;
  readonly voidedAt: string | null;
  readonly status: PaymentIntentStatus;
  /** The reference printed in the QR or sent to the gateway (unique per intent). */
  readonly reference: string;
  /** POS: the EMVCo string to draw as a QR code, on the counter and the customer display. */
  readonly qrPayload: string | null;
  /** Online: where the customer is sent to pay. */
  readonly redirectUrl: string | null;
  /** The gateway's payment id or the QR transaction id once paid. */
  readonly transactionId: string | null;
  readonly confirmedVia: PaymentConfirmation | null;
  readonly confirmedBy: { readonly id: string; readonly name: string } | null;
  readonly failureReason: string | null;
  readonly settlementId: string | null;
  readonly expiresAt: string;
  readonly paidAt: string | null;
  readonly createdAt: string;
  readonly refunds: readonly PaymentRefundDto[];
}

/** Where an order paid online stands (ONL-14). */
/** `held`: ONL-23 (D-206) — the gateway holds the amount; what is picked is taken at packing. */
export const ORDER_ONLINE_PAYMENT_STATUSES = [
  "awaiting",
  "held",
  "paid",
  "expired",
  "cancelled",
] as const;
export type OrderOnlinePaymentStatus = (typeof ORDER_ONLINE_PAYMENT_STATUSES)[number];
export const ORDER_ONLINE_PAYMENT_STATUS_LABELS: Readonly<
  Record<OrderOnlinePaymentStatus, string>
> = {
  awaiting: "Waiting for payment",
  held: "Amount held",
  paid: "Paid online",
  expired: "Not paid in time",
  cancelled: "Cancelled",
};

/** On an order paid online: what is due, paid and refunded, and the customer's pay link. */
export interface OrderOnlinePaymentDto {
  readonly status: OrderOnlinePaymentStatus;
  /** What the customer is asked to pay at checkout (the order's total). */
  readonly amountPaisa: number;
  readonly paidPaisa: number;
  /** ONL-23 (D-206): held on the customer's account, to be taken at packing. */
  readonly heldPaisa: number;
  /** Used by the order's sale at packing. */
  readonly appliedPaisa: number;
  /** Sent back, or being sent back, through the gateway. */
  readonly refundedPaisa: number;
  /** Unpaid orders are cancelled at this time. */
  readonly payBy: string | null;
  /** The signed page where the customer pays (also sent by SMS for orders keyed by staff). */
  readonly payUrl: string | null;
}

/** PUBLIC: the pay page of an order (`/api/v1/public/order-payments/:token`). */
export interface PublicOrderPaymentDto {
  readonly shop: string;
  readonly orderNumber: string;
  readonly branch: string;
  readonly status: OrderOnlinePaymentStatus;
  readonly amountPaisa: number;
  readonly paidPaisa: number;
  /** ONL-23 (D-206): held on the customer's account; what is picked is taken at packing. */
  readonly heldPaisa: number;
  readonly payBy: string | null;
  /** Gateways the customer may choose. */
  readonly gateways: readonly PaymentGateway[];
  /** The newest attempt. */
  readonly intent: {
    readonly id: string;
    readonly provider: PaymentIntentProvider;
    readonly status: PaymentIntentStatus;
    readonly redirectUrl: string | null;
    readonly failureReason: string | null;
  } | null;
}

// Settlements (PAY-07) --------------------------------------------------------------------------

export const PAYMENT_SETTLEMENT_STATUSES = ["draft", "posted", "cancelled"] as const;
export type PaymentSettlementStatus = (typeof PAYMENT_SETTLEMENT_STATUSES)[number];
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
export type SettlementLineMatch = (typeof SETTLEMENT_LINE_MATCHES)[number];
export const SETTLEMENT_LINE_MATCH_LABELS: Readonly<Record<SettlementLineMatch, string>> = {
  payment: "Payment matched",
  refund: "Refund matched",
  unmatched: "Not found in our records",
  amount_mismatch: "Amount differs",
  duplicate: "Already settled",
  outlet_mismatch: "Paid to another outlet",
  dispute: "Dispute debit matched",
};

export const gatewaySettlementLineInputSchema = z.strictObject({
  /** The gateway's transaction id (payment) or refund id. */
  transactionId: z.string().trim().min(1).max(PROVIDER_ID_MAX),
  /** Positive for a payment, negative for a refund taken back. */
  amountPaisa: z.int().refine((value) => value !== 0 && Math.abs(value) <= MAX_LINE_PAISA, {
    error: "Not zero, at most ৳1,000,000,000",
  }),
  /** The gateway's charge on this line (MDR), never negative. */
  feePaisa: z.int().min(0).max(MAX_LINE_PAISA).default(0),
  /** PAY-11 (D-203): the outlet (sub-merchant) the acquirer credited it to, when it says. */
  subMerchantId: z
    .string()
    .trim()
    .regex(MERCHANT_ID_PATTERN, { error: "Up to 25 letters or digits" })
    .nullable()
    .default(null),
});

export const createGatewaySettlementBodySchema = z
  .strictObject({
    id: idSchema,
    provider: z.enum(PAYMENT_INTENT_PROVIDERS),
    /** The day the gateway paid the money into the bank. */
    settledOn: businessDateSchema,
    /** The gateway's settlement or batch reference. */
    reference: textSchema(PROVIDER_ID_MAX),
    /** The bank account (cash account of kind bank) the money landed in. */
    cashAccountId: idSchema,
    /** What the bank statement shows arrived; must equal Σ amount − Σ fee. */
    netPaisa: z.int().min(-MAX_LINE_PAISA).max(MAX_LINE_PAISA),
    lines: z.array(gatewaySettlementLineInputSchema).min(1).max(MAX_SETTLEMENT_LINES),
    note: nullableTextSchema(NOTE_MAX).default(null),
  })
  .refine(
    (body) =>
      new Set(body.lines.map((line) => line.transactionId.toUpperCase())).size ===
      body.lines.length,
    { error: "Each transaction once", path: ["lines"] },
  );

export const postGatewaySettlementBodySchema = z.strictObject({
  /**
   * Lines that are not ours or differ: post them anyway to "other income" (positive) or
   * "gateway charges" (negative), with a note. Off: posting is refused while any remain.
   */
  acceptExceptions: z.boolean().default(false),
  note: nullableTextSchema(NOTE_MAX).default(null),
});

export const gatewaySettlementListQuerySchema = listQuerySchema({
  sort: ["settledOn", "createdAt", "netPaisa"],
  defaultSort: "-settledOn",
  filters: {
    provider: z.enum(PAYMENT_INTENT_PROVIDERS).optional(),
    status: z.enum(PAYMENT_SETTLEMENT_STATUSES).optional(),
    ...dateRangeQueryShape,
  },
}).refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

export interface GatewaySettlementLineDto {
  readonly id: string;
  readonly lineNo: number;
  readonly transactionId: string;
  readonly amountPaisa: number;
  readonly feePaisa: number;
  readonly match: SettlementLineMatch;
  readonly intentId: string | null;
  readonly refundId: string | null;
  /** What our records hold for a mismatch. */
  readonly expectedPaisa: number | null;
  /** PAY-11: the outlet the acquirer named, and the dispute a debit matched. */
  readonly subMerchantId: string | null;
  readonly disputeId: string | null;
  readonly branch: { readonly id: string; readonly code: string; readonly name: string } | null;
}

export interface GatewaySettlementDto {
  readonly id: string;
  readonly provider: PaymentIntentProvider;
  readonly settledOn: string;
  readonly reference: string;
  readonly cashAccount: { readonly id: string; readonly name: string };
  readonly status: PaymentSettlementStatus;
  readonly grossPaisa: number;
  readonly feePaisa: number;
  readonly netPaisa: number;
  readonly matchedLines: number;
  readonly exceptionLines: number;
  readonly note: string | null;
  readonly journalEntryId: string | null;
  readonly createdBy: { readonly id: string; readonly name: string };
  readonly postedBy: { readonly id: string; readonly name: string } | null;
  readonly createdAt: string;
  readonly postedAt: string | null;
  readonly lines: readonly GatewaySettlementLineDto[];
}

/**
 * PAY-11 (D-203): the acquirer's daily settlement file, sent as multipart form fields with one
 * `file` part (CSV or XLSX). Columns are found by their header (transaction id, amount, fee,
 * outlet, type); a refund or chargeback row is a debit. The bank account defaults to the central
 * Bangla QR settlement account. `netPaisa`, when given, must equal what the file comes to.
 */
export const importGatewaySettlementBodySchema = z.strictObject({
  id: idSchema,
  provider: z.enum(PAYMENT_INTENT_PROVIDERS),
  settledOn: businessDateSchema,
  reference: textSchema(PROVIDER_ID_MAX),
  cashAccountId: idSchema.nullable().default(null),
  netPaisa: z
    .string()
    .trim()
    .regex(WHOLE_PAISA_PATTERN, { error: "Whole paisa" })
    .transform(Number)
    .pipe(z.int().min(-MAX_LINE_PAISA).max(MAX_LINE_PAISA))
    .optional(),
  note: nullableTextSchema(NOTE_MAX).default(null),
});

/** PAY-11 (D-203): each outlet's Bangla QR set-up, as the acquirer needs to see it. */
export interface BanglaQrOutletDto {
  readonly branch: { readonly id: string; readonly code: string; readonly name: string };
  /** The merchant account in force at the branch (its own or the business's). */
  readonly merchant: BanglaQrMerchant | null;
  readonly ownAccount: boolean;
  readonly dynamicQr: boolean;
  /** Problems the acquirer would refuse: no sub-merchant id under a shared account, a clash. */
  readonly problems: readonly string[];
}

export interface BanglaQrSetupDto {
  readonly settlementAccount: { readonly id: string; readonly name: string } | null;
  readonly outlets: readonly BanglaQrOutletDto[];
}

/** PAY-07: what was taken online and what the gateways have paid out. */
export interface GatewayReconciliationDto {
  readonly from: string;
  readonly to: string;
  readonly providers: readonly {
    readonly provider: PaymentIntentProvider;
    readonly paidPaisa: number;
    readonly refundedPaisa: number;
    readonly settledGrossPaisa: number;
    readonly feePaisa: number;
    /** Paid less refunded, not yet in any posted settlement. */
    readonly unsettledPaisa: number;
    readonly unsettledCount: number;
    /** Unsettled for longer than the gateway's usual settlement days. */
    readonly overdueCount: number;
  }[];
}

export const gatewayReconciliationQuerySchema = z
  .strictObject({
    from: businessDateSchema,
    to: businessDateSchema,
  })
  .refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

export type PaymentIntentStatusValue = PaymentIntentStatus;
