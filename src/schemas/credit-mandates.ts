/**
 * CRD-20 (D-202): scheduled auto-debit of credit dues through a bKash agreement.
 *
 * The customer sets one up from the app or the statement link. They choose the most one charge
 * may take and the day of the month, then confirm it with bKash (PIN and OTP there). Each month,
 * on that day, the shop charges what has fallen due, up to the cap. A failed charge is tried again
 * on the next days, up to `credit.autoDebitRetries` times. A charge is a repayment attempt
 * (`payment_intents`, purpose `credit_repayment`) booked like any other. The customer or staff can
 * cancel the agreement at any time; it is cancelled at bKash too.
 */
import { z } from "zod";
import { idSchema, listQuerySchema, nullableTextSchema, positivePaisaSchema } from "./common";
import type { PaymentIntentStatus } from "./integrations";

/** A month's day that every month has. */
export const MANDATE_LAST_DAY = 28;
const MAX_REASON = 300;

export const CREDIT_MANDATE_STATUSES = ["pending", "active", "cancelled", "failed"] as const;
export type CreditMandateStatus = (typeof CREDIT_MANDATE_STATUSES)[number];
export const CREDIT_MANDATE_STATUS_LABELS: Readonly<Record<CreditMandateStatus, string>> = {
  pending: "Waiting for bKash confirmation",
  active: "Active",
  cancelled: "Cancelled",
  failed: "Not set up",
};

/** Gateways that take auto-debit agreements. */
export const MANDATE_PROVIDERS = ["bkash"] as const;
export type MandateProvider = (typeof MANDATE_PROVIDERS)[number];

export const createCreditMandateBodySchema = z.strictObject({
  id: idSchema,
  provider: z.enum(MANDATE_PROVIDERS).default("bkash"),
  /** The most one charge may take. */
  maxPerChargePaisa: positivePaisaSchema,
  dayOfMonth: z.int().min(1).max(MANDATE_LAST_DAY),
});
export type CreateCreditMandateBody = z.input<typeof createCreditMandateBodySchema>;

export const cancelCreditMandateBodySchema = z.strictObject({
  reason: nullableTextSchema(MAX_REASON).default(null),
});

export const creditMandateListQuerySchema = listQuerySchema({
  sort: ["createdAt"],
  defaultSort: "-createdAt",
  filters: {
    status: z.enum(CREDIT_MANDATE_STATUSES).optional(),
    customerId: idSchema.optional(),
  },
});

export interface CreditMandateChargeDto {
  /** `YYYY-MM`. */
  readonly period: string;
  readonly attempts: number;
  readonly intentId: string | null;
  readonly status: PaymentIntentStatus | null;
  readonly amountPaisa: number | null;
}

/** The customer's own view of their agreement. */
export interface OwnCreditMandateDto {
  readonly id: string;
  readonly provider: MandateProvider;
  readonly status: CreditMandateStatus;
  readonly maxPerChargePaisa: number;
  readonly dayOfMonth: number;
  /** The paying bKash number, masked. */
  readonly payer: string | null;
  /** While pending: where to confirm it at bKash. */
  readonly redirectUrl: string | null;
  readonly activatedAt: string | null;
  readonly cancelledAt: string | null;
  readonly cancelReason: string | null;
  readonly failureReason: string | null;
  readonly lastCharge: CreditMandateChargeDto | null;
  readonly createdAt: string;
}

export interface CreditMandateDto extends OwnCreditMandateDto {
  readonly customer: { readonly id: string; readonly code: string; readonly name: string };
  readonly cancelledBy: { readonly id: string; readonly name: string } | null;
}

/** The job's run: agreements charged, failed and skipped (nothing due). */
export interface CreditAutoDebitRunDto {
  readonly charged: number;
  readonly failed: number;
  readonly skipped: number;
}
