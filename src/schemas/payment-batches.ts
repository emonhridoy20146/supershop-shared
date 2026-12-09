/**
 * Supplier payment batches (PAY-08, PAY-09; D-149): a batch of bank transfers from one of the
 * business's bank accounts, each line on the rail its amount and urgency call for (BEFTN, RTGS or
 * NPSB), exported as the bank's bulk-payment file; the bank's return file marks lines paid or
 * returned (a returned payment is voided, so the bill is owed again).
 */
import { z } from "zod";
import {
  businessDateSchema,
  idSchema,
  listQuerySchema,
  nullableTextSchema,
  positivePaisaSchema,
  textSchema,
} from "./common";
import type { BranchRefDto, UserRefDto } from "./purchasing";
import {
  BANK_FILE_FORMAT_KEYS,
  PAYMENT_BATCH_STATUSES,
  PAYMENT_URGENCIES,
  type BANK_FILE_FIELDS,
  type BANK_FILE_FORMATS,
  type PAYMENT_BATCH_LINE_STATUSES,
  type PAYMENT_RAILS,
} from "../constants/payment-batches";
export {
  BANK_FILE_FIELDS,
  BANK_FILE_FORMATS,
  BANK_FILE_FORMAT_KEYS,
  PAYMENT_BATCH_LINE_STATUSES,
  PAYMENT_BATCH_STATUSES,
  PAYMENT_RAILS,
  PAYMENT_RAIL_LABELS,
  PAYMENT_URGENCIES,
  chooseRail,
} from "../constants/payment-batches";
export type PaymentRail = (typeof PAYMENT_RAILS)[number];
export type PaymentUrgency = (typeof PAYMENT_URGENCIES)[number];

export interface RailLimits {
  /** RTGS takes this much and more. */
  readonly rtgsMinPaisa: number;
  /** NPSB takes this much at most per transfer. */
  readonly npsbMaxPaisa: number;
  /** BEFTN takes this much at most per transfer. */
  readonly beftnMaxPaisa: number;
}

export const railLimitsSchema = z.strictObject({
  rtgsMinPaisa: z.int().positive(),
  npsbMaxPaisa: z.int().positive(),
  beftnMaxPaisa: z.int().positive(),
});
export type BankFileField = (typeof BANK_FILE_FIELDS)[number];

export interface BankFileFormat {
  readonly label: string;
  /** Column headers in the bank's order, with the field each holds. */
  readonly columns: readonly { readonly header: string; readonly field: BankFileField }[];
  /** Amount in taka with two decimals ("1250.50") or whole paisa. */
  readonly amount: "taka" | "paisa";
  /** Date layout of value_date. */
  readonly date: "YYYY-MM-DD" | "DD/MM/YYYY";
}
export type BankFileFormatKey = keyof typeof BANK_FILE_FORMATS;
export type PaymentBatchStatus = (typeof PAYMENT_BATCH_STATUSES)[number];
export type PaymentBatchLineStatus = (typeof PAYMENT_BATCH_LINE_STATUSES)[number];

export const createPaymentBatchBodySchema = z.strictObject({
  id: idSchema,
  /** The business's bank account the transfers leave from. */
  cashAccountId: idSchema,
  /** The day the bank should execute; defaults to today. */
  valueDate: businessDateSchema.optional(),
  /** Default urgency of the lines. */
  urgency: z.enum(PAYMENT_URGENCIES).default("normal"),
  note: nullableTextSchema(300).default(null),
  lines: z
    .array(
      z.strictObject({
        supplierId: idSchema,
        amountPaisa: positivePaisaSchema,
        urgency: z.enum(PAYMENT_URGENCIES).optional(),
        /** Bills this transfer settles; oldest open bills first when left out. */
        goodsReceiptIds: z.array(idSchema).max(100).optional(),
      }),
    )
    .min(1)
    .max(500),
});
export type CreatePaymentBatchBody = z.input<typeof createPaymentBatchBodySchema>;

export const exportPaymentBatchQuerySchema = z.strictObject({
  format: z.enum(BANK_FILE_FORMAT_KEYS).default("generic"),
});

/** PAY-09: the bank's answer, line by line (also accepted as a CSV/XLSX return file). */
export const paymentReturnsBodySchema = z.strictObject({
  lines: z
    .array(
      z.strictObject({
        reference: textSchema(40),
        status: z.enum(["paid", "returned"]),
        reason: nullableTextSchema(200).default(null),
      }),
    )
    .min(1)
    .max(1000),
});
export type PaymentReturnsBody = z.input<typeof paymentReturnsBodySchema>;

export const paymentBatchListQuerySchema = listQuerySchema({
  sort: ["createdAt", "valueDate"],
  defaultSort: "-createdAt",
  filters: {
    status: z.enum(PAYMENT_BATCH_STATUSES).optional(),
    cashAccountId: idSchema.optional(),
  },
});

export interface PaymentBatchLineDto {
  readonly id: string;
  /** What the bank file and the return file call this line. */
  readonly reference: string;
  readonly supplier: { readonly id: string; readonly code: string; readonly name: string };
  readonly payee: {
    readonly bankName: string;
    readonly branchName: string | null;
    readonly accountName: string;
    readonly accountNo: string;
    readonly routingNo: string | null;
  };
  readonly amountPaisa: number;
  readonly urgency: PaymentUrgency;
  readonly rail: PaymentRail;
  readonly status: PaymentBatchLineStatus;
  readonly supplierPaymentId: string | null;
  readonly returnReason: string | null;
}

export interface PaymentBatchDto {
  readonly id: string;
  readonly number: string;
  readonly branch: BranchRefDto;
  readonly cashAccount: { readonly id: string; readonly name: string };
  readonly valueDate: string;
  readonly status: PaymentBatchStatus;
  readonly note: string | null;
  readonly lines: readonly PaymentBatchLineDto[];
  readonly totalPaisa: number;
  readonly byRail: Readonly<
    Record<PaymentRail, { readonly count: number; readonly amountPaisa: number }>
  >;
  readonly fileFormat: BankFileFormatKey | null;
  readonly createdAt: string;
  readonly createdBy: UserRefDto | null;
  readonly approvedAt: string | null;
  readonly approvedBy: UserRefDto | null;
  readonly exportedAt: string | null;
}
