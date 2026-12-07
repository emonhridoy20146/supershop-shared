/**
 * Fiscal devices (task 7.16 part 3b, D-187; INT-09, VAT-18, VAT-19). Every sale and return of a
 * branch with an active fiscal device gets a fiscal receipt in the same transaction. Three paths:
 * `sdc` (a sales data controller per counter; the counter or its bridge signs and reports the
 * result), `efd` (a standalone electronic fiscal device per branch; its bridge pulls the queue
 * and reports), `pki` (the server signs the document with the device's registered key at once).
 * `simulator` signs with a server key for training and testing, never in production.
 * NBR's own wire format is applied inside the bridge once NBR publishes it; the API contract
 * (canonical document, its hash, approval code back) stays the same.
 */
import { z } from "zod";
import {
  businessDateSchema,
  idSchema,
  isOrderedDateRange,
  listQuerySchema,
  ORDERED_RANGE_ERROR,
  textSchema,
} from "./common";

export const FISCAL_DEVICE_MODES = ["sdc", "efd", "pki", "simulator"] as const;
export type FiscalDeviceMode = (typeof FISCAL_DEVICE_MODES)[number];

export const FISCAL_DEVICE_MODE_LABELS: Readonly<Record<FiscalDeviceMode, string>> = {
  sdc: "Sales data controller (per counter)",
  efd: "Electronic fiscal device (per branch)",
  pki: "Signed invoice (PKI certificate)",
  simulator: "Simulator (training only)",
};

/** Modes the server signs itself, inside the sale's transaction. */
export const SERVER_SIGNED_MODES = [
  "pki",
  "simulator",
] as const satisfies readonly FiscalDeviceMode[];

export const FISCAL_DEVICE_STATUSES = ["active", "retired"] as const;
export type FiscalDeviceStatus = (typeof FISCAL_DEVICE_STATUSES)[number];

export const FISCAL_RECEIPT_STATUSES = ["queued", "signed", "failed"] as const;
export type FiscalReceiptStatus = (typeof FISCAL_RECEIPT_STATUSES)[number];

export const FISCAL_RECEIPT_STATUS_LABELS: Readonly<Record<FiscalReceiptStatus, string>> = {
  queued: "Waiting for the device",
  signed: "Fiscalised",
  failed: "Failed — needs attention",
};

/** A void is a same-day cancellation of a signed sale: it gets its own signed document. */
export const FISCAL_DOC_TYPES = ["sale", "return", "void"] as const;
export type FiscalDocType = (typeof FISCAL_DOC_TYPES)[number];

/** Minutes before the next try after each failed attempt; after the last, the receipt fails. */
const FISCAL_RETRY_STEPS = {
  oneMinute: 1,
  fiveMinutes: 5,
  quarterHour: 15,
  oneHour: 60,
  threeHours: 180,
  halfDay: 720,
} as const;
export const FISCAL_RETRY_MINUTES: readonly number[] = Object.values(FISCAL_RETRY_STEPS);
export const FISCAL_MAX_ATTEMPTS = FISCAL_RETRY_MINUTES.length + 1;

const MAX_NAME = 80;
const MAX_SERIAL = 60;
const MAX_REASON = 300;
const MAX_PEM = 20_000;
const MAX_CODE = 120;
const MAX_SIGNED_PAYLOAD = 20_000;
const MAX_QUEUE_PAGE = 200;
const DEFAULT_QUEUE_PAGE = 50;

/**
 * A SHA-256 digest in lowercase hex: exactly 64 of 0-9, a-f.
 * Matches "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"; rejects "E3B0…", "abc".
 * https://regex101.com/?regex=%5E%5B0-9a-f%5D%7B64%7D%24&testString=e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855%0Aabc
 */
const SHA256_HEX = /^[0-9a-f]{64}$/;

const pemSchema = z
  .string()
  .trim()
  .min(1)
  .max(MAX_PEM)
  .refine((value) => value.startsWith("-----BEGIN ") && value.includes("-----END "), {
    error: "Paste the whole PEM block, from -----BEGIN to -----END",
  });

export const registerFiscalDeviceBodySchema = z
  .strictObject({
    id: idSchema,
    branchId: idSchema,
    /** The counter an SDC sits on; null = the whole branch (EFD, PKI, simulator). */
    terminalId: idSchema.nullable().default(null),
    mode: z.enum(FISCAL_DEVICE_MODES),
    name: textSchema(MAX_NAME),
    serialNo: textSchema(MAX_SERIAL),
    /** NBR's registration number for the device, once issued. */
    nbrRegistrationNo: textSchema(MAX_SERIAL).nullable().default(null),
    /** PKI only: the signing key (stored encrypted, never shown again). */
    privateKeyPem: pemSchema.nullable().default(null),
    /** PKI only: the certificate NBR issued for the key, printed in verification exports. */
    certificatePem: pemSchema.nullable().default(null),
  })
  .refine((body) => body.mode !== "sdc" || body.terminalId !== null, {
    error: "A sales data controller belongs to one counter",
    path: ["terminalId"],
  })
  .refine((body) => (body.mode === "pki") === (body.privateKeyPem !== null), {
    error: "A PKI device needs its private key; other devices take none",
    path: ["privateKeyPem"],
  });
export type RegisterFiscalDeviceBody = z.output<typeof registerFiscalDeviceBodySchema>;

export const updateFiscalDeviceBodySchema = z
  .strictObject({
    name: textSchema(MAX_NAME).optional(),
    nbrRegistrationNo: textSchema(MAX_SERIAL).nullable().optional(),
    /** Retiring is final: register a new device to replace it. */
    status: z.literal("retired").optional(),
    reason: textSchema(MAX_REASON),
  })
  .refine((body) => Object.keys(body).length > 1, { error: "Change at least one field" });

export const rotateFiscalKeyBodySchema = z.strictObject({
  privateKeyPem: pemSchema,
  certificatePem: pemSchema.nullable().default(null),
  reason: textSchema(MAX_REASON),
});

export const fiscalDeviceListQuerySchema = listQuerySchema({
  sort: ["name", "createdAt", "lastSeenAt"],
  defaultSort: "name",
  filters: {
    branchId: idSchema.optional(),
    mode: z.enum(FISCAL_DEVICE_MODES).optional(),
    status: z.enum([...FISCAL_DEVICE_STATUSES, "all"]).default("active"),
  },
});

export const fiscalReceiptListQuerySchema = listQuerySchema({
  sort: ["createdAt", "signedAt"],
  defaultSort: "-createdAt",
  filters: {
    branchId: idSchema.optional(),
    deviceId: idSchema.optional(),
    status: z.enum(FISCAL_RECEIPT_STATUSES).optional(),
    docType: z.enum(FISCAL_DOC_TYPES).optional(),
    from: businessDateSchema.optional(),
    to: businessDateSchema.optional(),
  },
}).refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

export const fiscalQueueQuerySchema = z.strictObject({
  deviceId: idSchema,
  limit: z.coerce.number().int().min(1).max(MAX_QUEUE_PAGE).default(DEFAULT_QUEUE_PAGE),
});

export const fiscalResultBodySchema = z.discriminatedUnion("outcome", [
  z.strictObject({
    outcome: z.literal("signed"),
    /** The `payloadHash` the device signed; must match the receipt's. */
    payloadHash: z.string().regex(SHA256_HEX, { error: "A SHA-256 hash in lowercase hex" }),
    approvalCode: textSchema(MAX_CODE),
    deviceRef: textSchema(MAX_CODE),
    /** The device's signature or signed document, as it returned it. */
    signedPayload: textSchema(MAX_SIGNED_PAYLOAD),
    signedAt: z.iso.datetime({ offset: true }),
  }),
  z.strictObject({ outcome: z.literal("failed"), error: textSchema(MAX_REASON) }),
]);
export type FiscalResultBody = z.output<typeof fiscalResultBodySchema>;

export const retryFiscalReceiptBodySchema = z.strictObject({ reason: textSchema(MAX_REASON) });

/** The document a device signs: canonical JSON of this object, hashed with SHA-256. */
export interface FiscalDocument {
  readonly type: FiscalDocType;
  readonly number: string;
  readonly issuedAt: string;
  readonly businessDate: string;
  readonly seller: {
    readonly name: string;
    readonly bin: string | null;
    readonly branchCode: string;
  };
  readonly buyer: { readonly name: string | null; readonly bin: string | null };
  /** Returns and voids: the invoice number of the sale they refer to. */
  readonly refersTo: string | null;
  readonly lines: readonly {
    readonly sku: string;
    readonly name: string;
    readonly qtyMilli: number;
    readonly netPaisa: number;
    readonly vatRateBp: number;
    readonly vatPaisa: number;
  }[];
  readonly netPaisa: number;
  readonly vatPaisa: number;
  readonly totalPaisa: number;
}

export interface FiscalDeviceDto {
  readonly id: string;
  readonly branch: { readonly id: string; readonly name: string };
  readonly terminal: { readonly id: string; readonly code: string } | null;
  readonly mode: FiscalDeviceMode;
  readonly name: string;
  readonly serialNo: string;
  readonly nbrRegistrationNo: string | null;
  readonly hasKey: boolean;
  readonly certificatePem: string | null;
  readonly keyRotatedAt: string | null;
  readonly status: FiscalDeviceStatus;
  readonly lastSeenAt: string | null;
  readonly lastError: string | null;
  readonly counts: Readonly<Record<FiscalReceiptStatus, number>>;
  readonly createdAt: string;
}

export interface FiscalReceiptDto {
  readonly id: string;
  readonly branchId: string;
  readonly device: { readonly id: string; readonly name: string; readonly mode: FiscalDeviceMode };
  readonly docType: FiscalDocType;
  readonly docId: string;
  readonly docNo: string;
  readonly docAt: string;
  readonly status: FiscalReceiptStatus;
  readonly attempts: number;
  readonly nextAttemptAt: string | null;
  readonly payloadHash: string;
  readonly approvalCode: string | null;
  readonly deviceRef: string | null;
  readonly signedAt: string | null;
  readonly lastError: string | null;
  readonly createdAt: string;
}

export interface FiscalReceiptDetailDto extends FiscalReceiptDto {
  readonly payload: FiscalDocument;
  readonly signedPayload: string | null;
}

export interface FiscalQueueItemDto {
  readonly receiptId: string;
  readonly payload: FiscalDocument;
  readonly payloadHash: string;
  readonly attempts: number;
}

export interface FiscalSummaryDto {
  readonly branchId: string;
  readonly devices: number;
  readonly counts: Readonly<Record<FiscalReceiptStatus, number>>;
  readonly oldestQueuedAt: string | null;
}

/** On a sale or return: the fiscal state printed on the receipt. */
export interface FiscalStampDto {
  readonly status: FiscalReceiptStatus;
  readonly approvalCode: string | null;
  readonly deviceRef: string | null;
  readonly signedAt: string | null;
}
