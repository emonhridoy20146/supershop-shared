/**
 * POS-27 and POS-33 (D-195).
 *
 * - The rounding ledger: every cash-rounding adjustment of a sale or return and every piece of
 *   change kept for a customer (wallet or points), append-only, for the cashier and accounts.
 * - E-receipts: the receipt link sent by WhatsApp, e-mail or SMS, to the sale's customer, a
 *   number or address typed at the counter, or one the customer left on the customer display's
 *   QR page (a receipt capture).
 */
import { z } from "zod";
import {
  bdMobileSchema,
  dateRangeQueryShape,
  idSchema,
  isOrderedDateRange,
  listQuerySchema,
  ORDERED_RANGE_ERROR,
} from "./common";
import type { ReceiptLinkDto } from "./sales";
import { emailSchema } from "./credentials";

// Rounding ledger (POS-27) -------------------------------------------------------------------

export const ROUNDING_ENTRY_KINDS = [
  "sale_rounding",
  "return_rounding",
  "change_to_wallet",
  "change_to_points",
] as const;
export type RoundingEntryKind = (typeof ROUNDING_ENTRY_KINDS)[number];
export const ROUNDING_ENTRY_KIND_LABELS: Readonly<Record<RoundingEntryKind, string>> = {
  sale_rounding: "Cash rounding on a sale",
  return_rounding: "Cash rounding on a return",
  change_to_wallet: "Change kept in the wallet",
  change_to_points: "Change kept as points",
};

export const roundingLedgerQuerySchema = listQuerySchema({
  sort: ["createdAt"],
  defaultSort: "-createdAt",
  filters: {
    ...dateRangeQueryShape,
    branchId: idSchema.optional(),
    shiftId: idSchema.optional(),
    kind: z.enum(ROUNDING_ENTRY_KINDS).optional(),
  },
}).refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

export interface RoundingEntryDto {
  readonly id: string;
  readonly kind: RoundingEntryKind;
  readonly businessDate: string;
  readonly branch: { readonly id: string; readonly code: string; readonly name: string };
  readonly shiftId: string | null;
  readonly sale: { readonly id: string; readonly invoiceNo: string } | null;
  readonly saleReturnId: string | null;
  readonly customer: { readonly id: string; readonly code: string; readonly name: string } | null;
  /** Rounding: + the shop gained, − it gave. Change: what the customer was credited. */
  readonly amountPaisa: number;
  readonly points: number | null;
  readonly createdAt: string;
}

/** Totals of the filtered entries by kind. */
export interface RoundingSummaryDto {
  readonly kind: RoundingEntryKind;
  readonly count: number;
  readonly amountPaisa: number;
  readonly points: number;
}

// E-receipts (POS-33) ------------------------------------------------------------------------

export const E_RECEIPT_CHANNELS = ["whatsapp", "email", "sms"] as const;
export type EReceiptChannel = (typeof E_RECEIPT_CHANNELS)[number];
export const E_RECEIPT_CHANNEL_LABELS: Readonly<Record<EReceiptChannel, string>> = {
  whatsapp: "WhatsApp",
  email: "E-mail",
  sms: "SMS",
};

const channelListSchema = z
  .array(z.enum(E_RECEIPT_CHANNELS))
  .min(1)
  .max(E_RECEIPT_CHANNELS.length)
  .refine((channels) => new Set(channels).size === channels.length, {
    error: "Name each channel once",
  });

export const sendEReceiptBodySchema = z.strictObject({
  /** Tried in order until one sends; the branch's `receipt.eReceiptChannels` when left out. */
  channels: channelListSchema.optional(),
  /** A number typed at the counter or on the customer display; else the sale's customer's. */
  phone: bdMobileSchema.optional(),
  email: emailSchema.optional(),
  /** A receipt capture the customer filled in on the display's QR page. */
  captureId: idSchema.optional(),
  validDays: z.int().min(1).max(90).default(30),
});

export interface EReceiptDto {
  readonly link: ReceiptLinkDto;
  /** The channel that sent it; null when none could. */
  readonly channel: EReceiptChannel | null;
  readonly attempts: readonly {
    readonly channel: EReceiptChannel;
    readonly status: string;
  }[];
}

export const RECEIPT_CAPTURE_STATUSES = ["open", "captured", "used", "expired"] as const;
export type ReceiptCaptureStatus = (typeof RECEIPT_CAPTURE_STATUSES)[number];

export const createReceiptCaptureBodySchema = z.strictObject({ id: idSchema });

export const receiptCaptureTokenParamSchema = z.strictObject({
  token: z.string().regex(/^[A-Za-z0-9_-]{43}$/, { error: "Invalid link" }),
});

/** What the customer leaves on the QR page: a number, an address, or both, and how to send. */
export const submitReceiptCaptureBodySchema = z
  .strictObject({
    phone: bdMobileSchema.optional(),
    email: emailSchema.optional(),
    channel: z.enum(E_RECEIPT_CHANNELS),
  })
  .refine((body) => (body.channel === "email" ? body.email : body.phone) !== undefined, {
    error: "Give the number or address for the channel you chose",
    path: ["channel"],
  });

/** The counter's view: the address stays masked. */
export interface ReceiptCaptureDto {
  readonly id: string;
  readonly status: ReceiptCaptureStatus;
  readonly expiresAt: string;
  readonly channel: EReceiptChannel | null;
  /** Masked, e.g. `0171****678` or `r***@mail.com`. */
  readonly address: string | null;
  readonly capturedAt: string | null;
  /** Only when the capture is created: the token and the page the display's QR opens. */
  readonly token?: string;
  readonly path?: string;
}

/** What the public QR page shows before the customer fills it in. */
export interface PublicReceiptCaptureDto {
  readonly shopName: string;
  readonly branchName: string;
  readonly status: ReceiptCaptureStatus;
  readonly expiresAt: string;
}
