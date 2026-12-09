/**
 * CRD-19 (D-201): a credit customer pays their dues from far away.
 *
 * - From the statement link sent by SMS, or from the app, they pay by bKash, Nagad or card
 *   (a gateway checkout), or by a dynamic Bangla QR. When the provider confirms the money, it
 *   becomes a customer payment allocated to the oldest bills first. If it is more than they owe
 *   by then, the rest is returned: through the gateway, or to their wallet for a QR.
 * - Or they transfer to the shop's bank account and send a claim (bank, reference, date, slip).
 *   Staff with `credit.transfer.verify` check it against the bank statement. Verifying it makes
 *   the customer payment; rejecting it records why.
 */
import { z } from "zod";
import {
  businessDateSchema,
  idSchema,
  isOrderedDateRange,
  ORDERED_RANGE_ERROR,
  listQuerySchema,
  nullableTextSchema,
  positivePaisaSchema,
  textSchema,
} from "./common";
import type { PaymentIntentProvider } from "./online-payments";
import { PAYMENT_INTENT_PROVIDERS } from "./online-payments";
import type { OwnCreditMandateDto } from "./credit-mandates";
import type { PaymentIntentStatus } from "./integrations";
import {
  CREDIT_TRANSFER_CLAIM_STATUSES,
  type CREDIT_REPAYMENT_SOURCES,
} from "../constants/credit-repayments";
export {
  CREDIT_REPAYMENT_SOURCES,
  CREDIT_TRANSFER_CLAIM_STATUSES,
  CREDIT_TRANSFER_CLAIM_STATUS_LABELS,
  MAX_SENT_STATEMENT_DAYS,
} from "../constants/credit-repayments";

const MAX_BANK_NAME = 80;
const MAX_REFERENCE = 60;
const MAX_NOTE = 300;
const MAX_ACCOUNT_FIELD = 80;

/** The shop's bank account a customer may transfer dues to (setting `credit.repaymentBankAccount`). */
export const repaymentBankAccountSchema = z.strictObject({
  bankName: textSchema(MAX_ACCOUNT_FIELD),
  branchName: textSchema(MAX_ACCOUNT_FIELD),
  accountName: textSchema(MAX_ACCOUNT_FIELD),
  accountNumber: textSchema(MAX_ACCOUNT_FIELD),
  routingNumber: nullableTextSchema(MAX_ACCOUNT_FIELD).default(null),
});
export type RepaymentBankAccount = z.output<typeof repaymentBankAccountSchema>;

/** Start paying: the whole balance when `amountPaisa` is left out. A retry with the same id is the same attempt. */
export const startCreditRepaymentBodySchema = z.strictObject({
  id: idSchema,
  provider: z.enum(PAYMENT_INTENT_PROVIDERS),
  amountPaisa: positivePaisaSchema.nullable().default(null),
});
export type StartCreditRepaymentBody = z.input<typeof startCreditRepaymentBodySchema>;
export type CreditTransferClaimStatus = (typeof CREDIT_TRANSFER_CLAIM_STATUSES)[number];
export type CreditRepaymentSource = (typeof CREDIT_REPAYMENT_SOURCES)[number];

export const createCreditTransferClaimBodySchema = z.strictObject({
  id: idSchema,
  amountPaisa: positivePaisaSchema,
  /** The bank the customer sent from. */
  bankName: textSchema(MAX_BANK_NAME),
  /** The bank's transaction reference on the customer's receipt. */
  reference: textSchema(MAX_REFERENCE),
  transferredOn: businessDateSchema,
  /** A photo or PDF of the receipt (an uploaded file, purpose `transfer_slip`). */
  slipFileId: idSchema.nullable().default(null),
  note: nullableTextSchema(MAX_NOTE).default(null),
});
export type CreateCreditTransferClaimBody = z.input<typeof createCreditTransferClaimBodySchema>;

export const verifyCreditTransferClaimBodySchema = z.strictObject({
  note: nullableTextSchema(MAX_NOTE).default(null),
});

export const rejectCreditTransferClaimBodySchema = z.strictObject({
  reason: textSchema(MAX_NOTE),
});

export const creditTransferClaimListQuerySchema = listQuerySchema({
  sort: ["createdAt", "amountPaisa"],
  defaultSort: "-createdAt",
  filters: {
    status: z.enum(CREDIT_TRANSFER_CLAIM_STATUSES).optional(),
    customerId: idSchema.optional(),
  },
});

export interface CreditTransferClaimDto {
  readonly id: string;
  readonly customer: { readonly id: string; readonly code: string; readonly name: string };
  readonly branch: { readonly id: string; readonly name: string };
  readonly source: CreditRepaymentSource;
  readonly amountPaisa: number;
  readonly bankName: string;
  readonly reference: string;
  readonly transferredOn: string;
  readonly slip: { readonly id: string; readonly url: string } | null;
  readonly note: string | null;
  readonly status: CreditTransferClaimStatus;
  readonly decidedBy: { readonly id: string; readonly name: string } | null;
  readonly decidedAt: string | null;
  readonly decisionNote: string | null;
  /** The customer payment made when it was verified. */
  readonly payment: { readonly id: string; readonly number: string } | null;
  readonly createdAt: string;
}

/** One gateway or QR attempt, as the customer sees it. */
export interface CreditRepaymentAttemptDto {
  readonly id: string;
  readonly provider: PaymentIntentProvider;
  readonly status: PaymentIntentStatus;
  readonly amountPaisa: number;
  /** Taken off the dues. */
  readonly appliedPaisa: number;
  /** Returned: through the gateway, or to the wallet (QR). */
  readonly returnedPaisa: number;
  readonly reference: string;
  /** Gateway: where to send the customer. */
  readonly redirectUrl: string | null;
  /** QR: the EMVCo string to draw. */
  readonly qrPayload: string | null;
  readonly failureReason: string | null;
  readonly expiresAt: string;
  readonly paidAt: string | null;
  readonly createdAt: string;
}

/** The pay page of the statement link and the app's "pay dues" screen. */
export interface CreditRepaymentPageDto {
  readonly shop: string;
  readonly customer: { readonly code: string; readonly name: string };
  readonly balancePaisa: number;
  readonly overduePaisa: number;
  /** The least that can be paid at once (the whole balance when it is less). */
  readonly minPaisa: number;
  /** Empty when remote repayment is off or nothing is owed. */
  readonly providers: readonly PaymentIntentProvider[];
  /** Null: bank transfers are not taken. */
  readonly bankAccount: RepaymentBankAccount | null;
  readonly attempts: readonly CreditRepaymentAttemptDto[];
  readonly claims: readonly Omit<CreditTransferClaimDto, "customer" | "decidedBy">[];
  /** CRD-20 (D-202): bKash auto-debit — whether it can be set up, and the latest agreement. */
  readonly autoDebit: {
    readonly offered: boolean;
    readonly mandate: OwnCreditMandateDto | null;
  };
}

/**
 * Staff send a customer their statement link by SMS now. Defaults: from the 1st of last month to
 * today. A link for the same period is replaced (the earlier SMS link stops working).
 */
export const sendStatementLinkBodySchema = z
  .strictObject({
    from: businessDateSchema.optional(),
    to: businessDateSchema.optional(),
  })
  .refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

export interface StatementLinkSentDto {
  readonly linkId: string;
  readonly periodFrom: string;
  readonly periodTo: string;
  readonly expiresAt: string;
  /** The SMS: masked number and how the provider took it. */
  readonly sms: { readonly to: string; readonly status: string };
}

/** CRD-08 (D-228): a due reminder sent by staff now. */
export interface DueReminderSentDto {
  /** Open invoices due on or before `dueDate` (overdue ones included). */
  readonly amountPaisa: number;
  /** The earliest due date of an open invoice. */
  readonly dueDate: string;
  readonly overdue: boolean;
  /** The whole account balance. */
  readonly balancePaisa: number;
  readonly sms: { readonly to: string; readonly status: string };
}
