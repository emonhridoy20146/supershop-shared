/**
 * Zod-free constants of `schemas/payment-batches.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/payment-batches.ts` re-exports them.
 */
import type {
  BankFileFormat,
  BankFileFormatKey,
  PaymentRail,
  PaymentUrgency,
  RailLimits,
} from "../schemas/payment-batches";

export const PAYMENT_RAILS = ["beftn", "rtgs", "npsb"] as const;

export const PAYMENT_RAIL_LABELS: Readonly<Record<PaymentRail, string>> = {
  beftn: "BEFTN (next settlement)",
  rtgs: "RTGS (same day, high value)",
  npsb: "NPSB (instant)",
};

export const PAYMENT_URGENCIES = ["normal", "urgent"] as const;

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

export const PAYMENT_BATCH_LINE_STATUSES = ["pending", "sent", "paid", "returned"] as const;
