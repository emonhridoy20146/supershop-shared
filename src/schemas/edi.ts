/**
 * SRM-12 (task 7.E15, D-213): EDI document exchange with large suppliers, alongside the portal
 * for small ones. One connection per supplier: the supplier's system sends order responses,
 * despatch advice (ASN) and invoices with its own EDI key, acting as one named portal user of
 * that supplier (so every portal rule and permission applies); the shop sends purchase orders,
 * their cancellation and receipt advice, pushed signed to the supplier's https address or kept
 * for the supplier to pull and acknowledge. Two formats: canonical JSON (integer paisa and
 * milli-units, like the rest of the API) and an EANCOM D.96A subset of UN/EDIFACT.
 */
import { z } from "zod";
import {
  businessDateSchema,
  idSchema,
  instantSchema,
  listQuerySchema,
  nonNegativePaisaSchema,
  nullableTextSchema,
  positiveMilliQtySchema,
  textSchema,
} from "./common";
import { PO_SUPPLIER_RESPONSES } from "./procurement";

export const EDI_FORMATS = ["json", "edifact"] as const;
export type EdiFormat = (typeof EDI_FORMATS)[number];
export const EDI_FORMAT_LABELS: Readonly<Record<EdiFormat, string>> = {
  json: "JSON (SuperShop canonical)",
  edifact: "UN/EDIFACT (EANCOM D.96A)",
};

/** What the shop sends. */
export const EDI_OUTBOUND_TYPES = ["order", "order_cancel", "receipt_advice"] as const;
/** What the supplier sends. */
export const EDI_INBOUND_TYPES = ["order_response", "asn", "invoice"] as const;
export const EDI_DOCUMENT_TYPES = [...EDI_OUTBOUND_TYPES, ...EDI_INBOUND_TYPES] as const;
export type EdiOutboundType = (typeof EDI_OUTBOUND_TYPES)[number];
export type EdiInboundType = (typeof EDI_INBOUND_TYPES)[number];
export type EdiDocumentType = (typeof EDI_DOCUMENT_TYPES)[number];
export const EDI_DOCUMENT_TYPE_LABELS: Readonly<Record<EdiDocumentType, string>> = {
  order: "Purchase order (ORDERS)",
  order_cancel: "Order cancellation (ORDERS, cancel)",
  receipt_advice: "Receipt advice (RECADV)",
  order_response: "Order response (ORDRSP)",
  asn: "Despatch advice / ASN (DESADV)",
  invoice: "Invoice (INVOIC)",
};
/** The EDIFACT message of each document type. */
export const EDIFACT_MESSAGE_TYPES: Readonly<Record<EdiDocumentType, string>> = {
  order: "ORDERS",
  order_cancel: "ORDERS",
  receipt_advice: "RECADV",
  order_response: "ORDRSP",
  asn: "DESADV",
  invoice: "INVOIC",
};

export const EDI_DIRECTIONS = ["in", "out"] as const;
export type EdiDirection = (typeof EDI_DIRECTIONS)[number];

/**
 * Outbound: `pending` (waiting to be pushed, or to be pulled) → `delivered` (2xx from the
 * supplier) → `acknowledged` (the supplier confirmed it); `failed` retries, `gave_up` stops.
 * Inbound: `accepted` (the document was created) or `rejected` (with the reason).
 */
export const EDI_MESSAGE_STATUSES = [
  "pending",
  "delivered",
  "failed",
  "gave_up",
  "acknowledged",
  "accepted",
  "rejected",
] as const;
export type EdiMessageStatus = (typeof EDI_MESSAGE_STATUSES)[number];
export const EDI_MESSAGE_STATUS_LABELS: Readonly<Record<EdiMessageStatus, string>> = {
  pending: "Waiting",
  delivered: "Delivered",
  failed: "Failed, will retry",
  gave_up: "Gave up",
  acknowledged: "Acknowledged",
  accepted: "Accepted",
  rejected: "Rejected",
};

/** `sse_` + 8 lookup characters + `_` + 40 secret characters; only the hash is stored. */
export const EDI_KEY_PREFIX = "sse_";
/** The content type EDIFACT is sent and accepted as (text/plain is accepted too). */
export const EDIFACT_CONTENT_TYPE = "application/edifact";
/** Largest inbound interchange, in bytes. */
export const EDI_MAX_BYTES = 1_000_000;

/** A partner identifier: a GLN or the ID agreed with the supplier (EDIFACT UNB, 0004/0010). */
const PARTNER_ID_MAX = 35;
/** EDIFACT references (BGM 1004, RFF 1154) are at most 35 characters. */
const REFERENCE_MAX = 35;
const MAX_URL = 500;
const MAX_IPS = 50;
const MAX_REASON = 300;
const MAX_LINES = 500;
const NOTE_MAX = 1000;
const SHORT_NOTE_MAX = 500;
const VEHICLE_MAX = 30;
/** Batch numbers, invoice and Mushak numbers, as in the portal. */
const CODE_MAX = 40;
const OUTBOX_PAGE_MAX = 100;
const OUTBOX_PAGE_DEFAULT = 50;
/** Order line numbers run up to twice the line limit (lines may be removed and re-added). */
const LINE_NO_MAX = MAX_LINES * 2;

const partnerIdSchema = z
  .string()
  .trim()
  .min(1)
  .max(PARTNER_ID_MAX)
  // EDIFACT-safe identifiers: letters, digits and . - _ /. Matches "8841234500005" and
  // "UNILEVER-BD"; rejects "ACME LTD" (space) and "A+B" (+ separates EDIFACT elements).
  // https://regex101.com/?regex=%5E%5BA-Za-z0-9._%5C-%2F%5D%2B%24&testString=UNILEVER-BD
  .regex(/^[A-Za-z0-9._\-/]+$/, { error: "Letters, digits and . - _ / only" });

const connectionShape = {
  /** The supplier's portal user the EDI key acts as. */
  actingUserId: idSchema,
  format: z.enum(EDI_FORMATS),
  /** The supplier's EDI identifier (their GLN, or the ID agreed). */
  partnerId: partnerIdSchema,
  /** Our identifier as the supplier knows it; null = the business GLN is not used. */
  ourId: partnerIdSchema.nullable(),
  /** Where orders are pushed (https); null = the supplier pulls them. */
  outboundUrl: z
    .url({ protocol: /^https?$/, error: "Enter the full https:// address" })
    .max(MAX_URL)
    .nullable(),
  /** Whether orders carry the agreed costs (PRI / MOA). */
  sendPrices: z.boolean(),
  /** Addresses the supplier's system may call from (exact IPs); empty = anywhere. */
  allowedIps: z.array(z.union([z.ipv4(), z.ipv6()])).max(MAX_IPS),
};

export const createEdiConnectionBodySchema = z.strictObject({
  id: idSchema,
  supplierId: idSchema,
  ...connectionShape,
  ourId: connectionShape.ourId.default(null),
  outboundUrl: connectionShape.outboundUrl.default(null),
  sendPrices: connectionShape.sendPrices.default(true),
  allowedIps: connectionShape.allowedIps.default([]),
});
export type CreateEdiConnectionBody = z.input<typeof createEdiConnectionBodySchema>;

export const updateEdiConnectionBodySchema = z
  .strictObject({
    ...connectionShape,
    isActive: z.boolean(),
    /** Required when switching the connection off. */
    reason: textSchema(MAX_REASON).nullable(),
  })
  .partial()
  .refine((body) => body.isActive !== false || Boolean(body.reason), {
    error: "Say why the connection is switched off",
    path: ["reason"],
  });
export type UpdateEdiConnectionBody = z.input<typeof updateEdiConnectionBodySchema>;

export const ediConnectionListQuerySchema = listQuerySchema({
  sort: ["createdAt", "supplier"],
  defaultSort: "-createdAt",
  filters: {
    status: z.enum(["active", "inactive", "all"]).default("all"),
    supplierId: idSchema.optional(),
  },
});

export const ediMessageListQuerySchema = listQuerySchema({
  sort: ["createdAt"],
  defaultSort: "-createdAt",
  filters: {
    connectionId: idSchema.optional(),
    supplierId: idSchema.optional(),
    direction: z.enum(EDI_DIRECTIONS).optional(),
    documentType: z.enum(EDI_DOCUMENT_TYPES).optional(),
    status: z.enum(EDI_MESSAGE_STATUSES).optional(),
    /** The purchase order the message is about. */
    purchaseOrderId: idSchema.optional(),
  },
});

/** The supplier's pull: outbound messages not yet acknowledged. */
export const ediOutboxQuerySchema = z.strictObject({
  status: z.enum(["unacknowledged", "all"]).default("unacknowledged"),
  limit: z.coerce.number().int().min(1).max(OUTBOX_PAGE_MAX).default(OUTBOX_PAGE_DEFAULT),
});

export const acknowledgeEdiMessageBodySchema = z.strictObject({
  /** The supplier's own reference for the message, kept with it. */
  reference: nullableTextSchema(REFERENCE_MAX).default(null),
});

// ---------------------------------------------------------------------------------------------
// Canonical JSON documents the supplier sends. Lines name the order line by its number.

/** The interchange reference: each document is processed once per connection. */
const refSchema = textSchema(REFERENCE_MAX);
/** The purchase order number as printed on the order (e.g. "PO-DHK-2612-0004"). */
const orderNumberSchema = textSchema(REFERENCE_MAX);
const lineNoSchema = z.number().int().min(1).max(LINE_NO_MAX);

export const ediOrderResponseDocumentSchema = z.strictObject({
  type: z.literal("order_response"),
  ref: refSchema,
  orderNumber: orderNumberSchema,
  response: z.enum(PO_SUPPLIER_RESPONSES),
  note: nullableTextSchema(NOTE_MAX).default(null),
  expectedDate: businessDateSchema.nullable().default(null),
  lines: z
    .array(
      z.strictObject({
        lineNo: lineNoSchema,
        qtyMilli: positiveMilliQtySchema.nullable().default(null),
        costPaisa: nonNegativePaisaSchema.nullable().default(null),
      }),
    )
    .max(MAX_LINES)
    .default([]),
});

export const ediAsnDocumentSchema = z.strictObject({
  type: z.literal("asn"),
  ref: refSchema,
  /** The supplier's despatch advice number. */
  despatchNo: textSchema(REFERENCE_MAX),
  orderNumber: orderNumberSchema,
  expectedAt: instantSchema.nullable().default(null),
  vehicleNo: z.string().trim().min(1).max(VEHICLE_MAX).nullable().default(null),
  note: nullableTextSchema(NOTE_MAX).default(null),
  lines: z
    .array(
      z.strictObject({
        lineNo: lineNoSchema,
        qtyMilli: positiveMilliQtySchema,
        batchNo: z.string().trim().min(1).max(CODE_MAX).nullable().default(null),
        expiryDate: businessDateSchema.nullable().default(null),
      }),
    )
    .min(1)
    .max(MAX_LINES),
});

export const ediInvoiceDocumentSchema = z.strictObject({
  type: z.literal("invoice"),
  ref: refSchema,
  orderNumber: orderNumberSchema,
  /**
   * The goods receipt invoiced, as sent in our receipt advice; null = the order's only posted
   * receipt that has no invoice yet.
   */
  receiptNumber: nullableTextSchema(REFERENCE_MAX).default(null),
  invoiceNo: textSchema(CODE_MAX),
  invoiceDate: businessDateSchema,
  /** Before VAT. */
  subtotalPaisa: nonNegativePaisaSchema,
  vatPaisa: nonNegativePaisaSchema,
  /** The supplier's Mushak-6.3 number, when VAT-registered. */
  mushakNo: nullableTextSchema(CODE_MAX).default(null),
  note: nullableTextSchema(SHORT_NOTE_MAX).default(null),
});

export const ediInboundDocumentSchema = z.discriminatedUnion("type", [
  ediOrderResponseDocumentSchema,
  ediAsnDocumentSchema,
  ediInvoiceDocumentSchema,
]);
export type EdiInboundDocument = z.output<typeof ediInboundDocumentSchema>;
export type EdiInboundDocumentInput = z.input<typeof ediInboundDocumentSchema>;

// ---------------------------------------------------------------------------------------------
// Canonical JSON documents the shop sends.

export interface EdiPartyDto {
  readonly id: string | null;
  readonly name: string;
}

export interface EdiOrderLineDto {
  readonly lineNo: number;
  readonly sku: string;
  /** The primary GTIN / barcode, when the item has one. */
  readonly gtin: string | null;
  readonly name: string;
  readonly unitCode: string;
  readonly pack: { readonly unitCode: string; readonly factorMilli: number } | null;
  readonly qtyMilli: number;
  /** Only when the connection sends prices. */
  readonly costPaisa?: number;
  readonly lineTotalPaisa?: number;
}

export interface EdiOrderDocumentDto {
  readonly type: "order" | "order_cancel";
  readonly ref: string;
  readonly orderNumber: string;
  readonly orderDate: string;
  readonly expectedDate: string | null;
  readonly note: string | null;
  readonly buyer: EdiPartyDto & { readonly bin: string | null };
  readonly supplier: EdiPartyDto & { readonly code: string };
  readonly deliverTo: {
    readonly code: string;
    readonly name: string;
    readonly address: string | null;
  };
  readonly lines: readonly EdiOrderLineDto[];
  readonly totalPaisa?: number;
  /** Set on a cancellation. */
  readonly cancelReason?: string | null;
}

export interface EdiReceiptAdviceDocumentDto {
  readonly type: "receipt_advice";
  readonly ref: string;
  readonly receiptNumber: string;
  readonly receivedDate: string;
  readonly orderNumber: string | null;
  readonly deliverTo: { readonly code: string; readonly name: string };
  readonly lines: readonly {
    readonly lineNo: number;
    /** The order line it was received against, when it was. */
    readonly orderLineNo: number | null;
    readonly sku: string;
    readonly gtin: string | null;
    readonly receivedMilli: number;
    readonly batchNo: string | null;
    readonly expiryDate: string | null;
  }[];
}

export type EdiOutboundDocumentDto = EdiOrderDocumentDto | EdiReceiptAdviceDocumentDto;

// ---------------------------------------------------------------------------------------------
// DTOs

export interface EdiConnectionDto {
  readonly id: string;
  readonly supplier: { readonly id: string; readonly code: string; readonly name: string };
  readonly actingUser: { readonly id: string; readonly name: string; readonly isActive: boolean };
  readonly format: EdiFormat;
  readonly partnerId: string;
  readonly ourId: string | null;
  readonly outboundUrl: string | null;
  /** push = orders are POSTed to `outboundUrl`; pull = the supplier fetches them. */
  readonly mode: "push" | "pull";
  readonly sendPrices: boolean;
  readonly allowedIps: readonly string[];
  /** `sse_AbCd1234_…`: enough to recognise the key, never enough to use it. */
  readonly keyPrefix: string;
  readonly keyRotatedAt: string;
  readonly isActive: boolean;
  readonly disabledReason: string | null;
  readonly lastInboundAt: string | null;
  readonly lastOutboundAt: string | null;
  /** Outbound messages waiting, failing or given up. */
  readonly backlog: { readonly pending: number; readonly failed: number; readonly gaveUp: number };
  readonly createdBy: { readonly id: string; readonly name: string };
  readonly createdAt: string;
  readonly updatedAt: string;
}

/** Returned once, when the connection is made or a credential rotated. */
export interface EdiConnectionCredentialsDto {
  readonly connection: EdiConnectionDto;
  /** The EDI key the supplier's system sends as `Authorization: Bearer`. */
  readonly key?: string;
  /** The secret our pushed messages are signed with (push mode). */
  readonly signingSecret?: string;
}

export interface EdiMessageDto {
  readonly id: string;
  readonly connectionId: string;
  readonly supplier: { readonly id: string; readonly code: string; readonly name: string };
  readonly direction: EdiDirection;
  readonly documentType: EdiDocumentType;
  readonly format: EdiFormat;
  /** Interchange reference (EDIFACT: `<UNB 0020>/<UNH 0062>`). */
  readonly controlRef: string;
  /** The supplier's own number for the document (despatch advice, invoice). */
  readonly partnerDocumentNo: string | null;
  readonly status: EdiMessageStatus;
  /** The document it created or carries. */
  readonly entity: {
    readonly type: "purchase_order" | "asn" | "supplier_invoice" | "goods_receipt";
    readonly id: string;
    readonly number: string | null;
  } | null;
  readonly purchaseOrderId: string | null;
  readonly error: string | null;
  readonly attempts: number;
  readonly lastStatusCode: number | null;
  readonly nextAttemptAt: string | null;
  readonly deliveredAt: string | null;
  readonly acknowledgedAt: string | null;
  readonly acknowledgementRef: string | null;
  readonly createdAt: string;
}

export interface EdiMessageDetailDto extends EdiMessageDto {
  /** The document exactly as sent or received. */
  readonly payload: string;
}

/** What the supplier's system gets back for an interchange. */
export interface EdiInboundResultDto {
  readonly results: readonly {
    readonly messageId: string;
    readonly controlRef: string;
    readonly documentType: EdiInboundType | null;
    readonly status: "accepted" | "rejected";
    /** Already processed earlier: the earlier outcome, nothing done again. */
    readonly duplicate: boolean;
    readonly entity: EdiMessageDto["entity"];
    readonly error: string | null;
  }[];
}

/** One outbound message as the supplier pulls it. */
export interface EdiOutboxMessageDto {
  readonly id: string;
  readonly documentType: EdiOutboundType;
  readonly format: EdiFormat;
  readonly controlRef: string;
  readonly createdAt: string;
  readonly payload: string;
}
