/**
 * PAY-11 (D-203): payment disputes. The acquirer (Bangla QR) or a gateway tells the shop that a
 * payer disputes a payment (a chargeback). Accounts record it against the payment, answer with
 * evidence before the acquirer's deadline, and record the outcome. A lost dispute is money the
 * acquirer takes back: it is booked as a loss against the provider's receipts account, and the
 * debit line in a later settlement file matches it. While a dispute is open, that much of the
 * payment cannot also be refunded.
 */
import { z } from "zod";
import {
  booleanQuerySchema,
  businessDateSchema,
  dateRangeQueryShape,
  idSchema,
  isOrderedDateRange,
  listQuerySchema,
  nullableTextSchema,
  ORDERED_RANGE_ERROR,
  positivePaisaSchema,
  textSchema,
} from "./common";
import { PAYMENT_INTENT_PROVIDERS, type PaymentIntentProvider } from "./online-payments";

const CASE_REFERENCE_MAX = 60;
const NOTE_MAX = 1000;
/** Evidence files sent with one answer. */
export const MAX_DISPUTE_EVIDENCE_FILES = 10;

export const PAYMENT_DISPUTE_STATUSES = ["open", "responded", "won", "lost"] as const;
export type PaymentDisputeStatus = (typeof PAYMENT_DISPUTE_STATUSES)[number];
export const PAYMENT_DISPUTE_STATUS_LABELS: Readonly<Record<PaymentDisputeStatus, string>> = {
  open: "Open",
  responded: "Answered, waiting for the acquirer",
  won: "Won",
  lost: "Lost",
};

/** Disputes that still need an answer or an outcome. */
export const LIVE_DISPUTE_STATUSES = ["open", "responded"] as const;

export const PAYMENT_DISPUTE_REASONS = [
  "not_authorised",
  "not_received",
  "duplicate",
  "amount_differs",
  "refund_not_processed",
  "other",
] as const;
export type PaymentDisputeReason = (typeof PAYMENT_DISPUTE_REASONS)[number];
export const PAYMENT_DISPUTE_REASON_LABELS: Readonly<Record<PaymentDisputeReason, string>> = {
  not_authorised: "Payer says they did not make it",
  not_received: "Goods not received",
  duplicate: "Paid twice",
  amount_differs: "Charged a different amount",
  refund_not_processed: "Refund promised but not received",
  other: "Other",
};

export const PAYMENT_DISPUTE_OUTCOMES = ["won", "lost"] as const;

export const openPaymentDisputeBodySchema = z
  .strictObject({
    /** Client id (UUIDv7): a retried request returns the same dispute. */
    id: idSchema,
    /** The paid payment (intent) the payer disputes. */
    intentId: idSchema,
    /** The acquirer's or gateway's case number. */
    caseReference: textSchema(CASE_REFERENCE_MAX),
    reason: z.enum(PAYMENT_DISPUTE_REASONS),
    amountPaisa: positivePaisaSchema,
    openedOn: businessDateSchema,
    /** The acquirer's deadline for the shop's answer. */
    respondBy: businessDateSchema,
    note: nullableTextSchema(NOTE_MAX).default(null),
  })
  .refine((body) => body.respondBy >= body.openedOn, {
    error: "The deadline cannot be before the dispute opened",
    path: ["respondBy"],
  });

export const respondPaymentDisputeBodySchema = z.strictObject({
  /** What the shop told the acquirer. */
  response: textSchema(NOTE_MAX),
  /** Receipts, CCTV stills, delivery proof (uploaded files, purpose `dispute_evidence`). */
  evidenceFileIds: z
    .array(idSchema)
    .max(MAX_DISPUTE_EVIDENCE_FILES)
    .default([])
    .refine((ids) => new Set(ids).size === ids.length, { error: "Each file once" }),
});

export const resolvePaymentDisputeBodySchema = z.strictObject({
  outcome: z.enum(PAYMENT_DISPUTE_OUTCOMES),
  /** Lost: how much the acquirer took back (at most the disputed amount; default all of it). */
  lostPaisa: positivePaisaSchema.optional(),
  note: textSchema(NOTE_MAX),
});

export const paymentDisputeListQuerySchema = listQuerySchema({
  sort: ["openedOn", "respondBy", "amountPaisa"],
  defaultSort: "respondBy",
  filters: {
    status: z.enum(PAYMENT_DISPUTE_STATUSES).optional(),
    provider: z.enum(PAYMENT_INTENT_PROVIDERS).optional(),
    branchId: idSchema.optional(),
    /** The disputes of one payment. */
    intentId: idSchema.optional(),
    /** Live disputes whose deadline has passed. */
    overdue: booleanQuerySchema.optional(),
    ...dateRangeQueryShape,
  },
}).refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

export interface PaymentDisputeDto {
  readonly id: string;
  readonly provider: PaymentIntentProvider;
  readonly caseReference: string;
  readonly reason: PaymentDisputeReason;
  readonly status: PaymentDisputeStatus;
  readonly branch: { readonly id: string; readonly code: string; readonly name: string };
  readonly payment: {
    readonly intentId: string;
    readonly reference: string;
    readonly transactionId: string | null;
    readonly amountPaisa: number;
    readonly paidAt: string | null;
  };
  readonly amountPaisa: number;
  /** What the acquirer took back (lost only). */
  readonly lostPaisa: number | null;
  readonly openedOn: string;
  readonly respondBy: string;
  /** Live and past its deadline. */
  readonly overdue: boolean;
  readonly note: string | null;
  readonly response: string | null;
  readonly evidence: readonly {
    readonly id: string;
    readonly name: string;
    readonly url: string;
  }[];
  readonly resolutionNote: string | null;
  readonly journalEntryId: string | null;
  /** The settlement whose debit line matched the loss. */
  readonly settlementId: string | null;
  readonly createdBy: { readonly id: string; readonly name: string };
  readonly respondedBy: { readonly id: string; readonly name: string } | null;
  readonly resolvedBy: { readonly id: string; readonly name: string } | null;
  readonly createdAt: string;
  readonly respondedAt: string | null;
  readonly resolvedAt: string | null;
}
