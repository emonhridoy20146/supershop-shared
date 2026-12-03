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

export const PAYMENT_RAILS = ["beftn", "rtgs", "npsb"] as const;
export type PaymentRail = (typeof PAYMENT_RAILS)[number];
export const PAYMENT_RAIL_LABELS: Readonly<Record<PaymentRail, string>> = {
  beftn: "BEFTN (next settlement)",
  rtgs: "RTGS (same day, high value)",
  npsb: "NPSB (instant)",
};

export const PAYMENT_URGENCIES = ["normal", "urgent"] as const;
export type PaymentUrgency = (typeof PAYMENT_URGENCIES)[number];

export interface RailLimits {
  /** RTGS takes this much and more. */
  readonly rtgsMinPaisa: number;
  /** NPSB takes this much at most per transfer. */
  readonly npsbMaxPaisa: number;
  /** BEFTN takes this much at most per transfer. */
  readonly beftnMaxPaisa: number;
}

/**
 * PAY-08: the rail for a transfer. Urgent: RTGS when the amount reaches the RTGS minimum, else
 * NPSB when within its limit, else BEFTN. Normal: BEFTN, unless the amount is above BEFTN's
 * limit (then RTGS).
 */
export function chooseRail(input: {
  readonly amountPaisa: number;
  readonly urgency: PaymentUrgency;
  readonly limits: RailLimits;
}): PaymentRail {
  const { amountPaisa, limits } = input;
  if (input.urgency === "urgent") {
    if (amountPaisa >= limits.rtgsMinPaisa) return "rtgs";
    if (amountPaisa <= limits.npsbMaxPaisa) return "npsb";
    return "beftn";
  }
  return amountPaisa > limits.beftnMaxPaisa ? "rtgs" : "beftn";
}

export const railLimitsSchema = z.strictObject({
  rtgsMinPaisa: z.int().positive(),
  npsbMaxPaisa: z.int().positive(),
  beftnMaxPaisa: z.int().positive(),
});

// Bank file formats -----------------------------------------------------------------------------

export const BANK_FILE_FIELDS = [
  "reference",
  "rail",
  "payee_name",
  "payee_account",
  "payee_bank",
  "payee_branch",
  "routing_no",
  "amount",
  "value_date",
  "debit_account",
  "narration",
] as const;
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

/**
 * PAY-09: bulk-payment layouts. `generic` is the plain BEFTN/RTGS/NPSB upload most banks accept;
 * the named ones follow each bank's corporate upload template as known when this was built
 * (owner question Q-PAY09: confirm with the bank before first use).
 */
export const BANK_FILE_FORMATS = {
  generic: {
    label: "Generic BEFTN/RTGS/NPSB upload",
    columns: [
      { header: "Reference", field: "reference" },
      { header: "Payment Type", field: "rail" },
      { header: "Beneficiary Name", field: "payee_name" },
      { header: "Beneficiary Account", field: "payee_account" },
      { header: "Beneficiary Bank", field: "payee_bank" },
      { header: "Routing Number", field: "routing_no" },
      { header: "Amount", field: "amount" },
      { header: "Value Date", field: "value_date" },
      { header: "Remarks", field: "narration" },
    ],
    amount: "taka",
    date: "YYYY-MM-DD",
  },
  dbbl: {
    label: "Dutch-Bangla Bank corporate upload",
    columns: [
      { header: "SL Reference", field: "reference" },
      { header: "Debit A/C", field: "debit_account" },
      { header: "Credit A/C", field: "payee_account" },
      { header: "Credit A/C Name", field: "payee_name" },
      { header: "Routing No", field: "routing_no" },
      { header: "Amount", field: "amount" },
      { header: "Channel", field: "rail" },
      { header: "Narration", field: "narration" },
    ],
    amount: "taka",
    date: "DD/MM/YYYY",
  },
  brac: {
    label: "BRAC Bank bulk payment",
    columns: [
      { header: "Customer Reference", field: "reference" },
      { header: "Transfer Type", field: "rail" },
      { header: "Value Date", field: "value_date" },
      { header: "Debit Account", field: "debit_account" },
      { header: "Beneficiary Name", field: "payee_name" },
      { header: "Beneficiary Account No", field: "payee_account" },
      { header: "Beneficiary Bank Name", field: "payee_bank" },
      { header: "Beneficiary Branch", field: "payee_branch" },
      { header: "Routing No", field: "routing_no" },
      { header: "Amount", field: "amount" },
      { header: "Payment Details", field: "narration" },
    ],
    amount: "taka",
    date: "DD/MM/YYYY",
  },
  city: {
    label: "City Bank CityTouch bulk transfer",
    columns: [
      { header: "Reference", field: "reference" },
      { header: "Beneficiary Account", field: "payee_account" },
      { header: "Beneficiary Name", field: "payee_name" },
      { header: "Routing", field: "routing_no" },
      { header: "Amount (BDT)", field: "amount" },
      { header: "Mode", field: "rail" },
      { header: "Purpose", field: "narration" },
    ],
    amount: "taka",
    date: "YYYY-MM-DD",
  },
} as const satisfies Record<string, BankFileFormat>;
export type BankFileFormatKey = keyof typeof BANK_FILE_FORMATS;
export const BANK_FILE_FORMAT_KEYS = Object.keys(BANK_FILE_FORMATS) as [
  BankFileFormatKey,
  ...BankFileFormatKey[],
];

// Batches ---------------------------------------------------------------------------------------

export const PAYMENT_BATCH_STATUSES = [
  "draft",
  "approved",
  "exported",
  "settled",
  "cancelled",
] as const;
export type PaymentBatchStatus = (typeof PAYMENT_BATCH_STATUSES)[number];

export const PAYMENT_BATCH_LINE_STATUSES = ["pending", "sent", "paid", "returned"] as const;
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
