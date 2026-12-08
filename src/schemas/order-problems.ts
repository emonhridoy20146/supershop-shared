/**
 * ONL-24 (D-207): "Report a problem" with a delivered online order. The customer picks the
 * lines and what was wrong, adds photos, and chooses a replacement, wallet credit (store credit)
 * or a refund — within a time window that is shorter for fresh goods. Staff approve (possibly
 * fewer units, or another remedy) or reject; the customer sees where the refund stands.
 */
import { z } from "zod";
import {
  businessDateSchema,
  idSchema,
  listQuerySchema,
  positiveMilliQtySchema,
  textSchema,
} from "./common";

export const ORDER_PROBLEM_KINDS = [
  "damaged",
  "missing",
  "wrong_item",
  "expired",
  "poor_quality",
  "other",
] as const;
export type OrderProblemKind = (typeof ORDER_PROBLEM_KINDS)[number];
export const ORDER_PROBLEM_KIND_LABELS: Readonly<Record<OrderProblemKind, string>> = {
  damaged: "Damaged or leaking",
  missing: "Missing from the bag",
  wrong_item: "Wrong item",
  expired: "Expired or near expiry",
  poor_quality: "Not fresh or poor quality",
  other: "Something else",
};

export const ORDER_PROBLEM_REMEDIES = ["replacement", "wallet", "refund"] as const;
export type OrderProblemRemedy = (typeof ORDER_PROBLEM_REMEDIES)[number];
export const ORDER_PROBLEM_REMEDY_LABELS: Readonly<Record<OrderProblemRemedy, string>> = {
  replacement: "Send a replacement",
  wallet: "Credit my wallet",
  refund: "Refund my money",
};

export const ORDER_PROBLEM_STATUSES = ["open", "approved", "rejected"] as const;
export type OrderProblemStatus = (typeof ORDER_PROBLEM_STATUSES)[number];
export const ORDER_PROBLEM_STATUS_LABELS: Readonly<Record<OrderProblemStatus, string>> = {
  open: "Being reviewed",
  approved: "Approved",
  rejected: "Not approved",
};

/** Where the money of an approved problem stands, as the customer sees it. */
export const ORDER_PROBLEM_REFUND_STATES = [
  "none",
  "credited",
  "processing",
  "refunded",
  "failed",
  "cash_given",
] as const;
export type OrderProblemRefundState = (typeof ORDER_PROBLEM_REFUND_STATES)[number];
export const ORDER_PROBLEM_REFUND_STATE_LABELS: Readonly<Record<OrderProblemRefundState, string>> =
  {
    none: "No refund",
    credited: "Added to your wallet",
    processing: "Refund on its way",
    refunded: "Refunded",
    failed: "Refund delayed — the shop is on it",
    cash_given: "Refunded in cash",
  };

/** Photos sent with one report. */
export const MAX_ORDER_PROBLEM_PHOTOS = 4;
const MAX_LINES = 200;
const NOTE_MAX = 1000;
const STAFF_NOTE_MAX = 500;

export const reportOrderProblemBodySchema = z.strictObject({
  /** The report's id: also the idempotency key. */
  id: idSchema,
  lines: z
    .array(
      z.strictObject({
        itemId: idSchema,
        qtyMilli: positiveMilliQtySchema,
        kind: z.enum(ORDER_PROBLEM_KINDS),
      }),
    )
    .min(1)
    .max(MAX_LINES)
    .refine((lines) => new Set(lines.map((line) => line.itemId)).size === lines.length, {
      error: "A line is listed twice",
    }),
  note: textSchema(NOTE_MAX),
  /** Uploaded first (purpose `order_problem_photo`). */
  photoFileIds: z
    .array(idSchema)
    .max(MAX_ORDER_PROBLEM_PHOTOS)
    .refine((ids) => new Set(ids).size === ids.length, { error: "A photo is listed twice" })
    .default([]),
  remedy: z.enum(ORDER_PROBLEM_REMEDIES),
});
export type ReportOrderProblemBody = z.input<typeof reportOrderProblemBodySchema>;

export const resolveOrderProblemBodySchema = z.discriminatedUnion("decision", [
  z.strictObject({
    decision: z.literal("approve"),
    /** Another remedy than the customer asked for (told to the customer). */
    remedy: z.enum(ORDER_PROBLEM_REMEDIES).optional(),
    /** Fewer units than reported, per line; omitted lines are approved as reported. */
    lines: z
      .array(z.strictObject({ itemId: idSchema, qtyMilli: positiveMilliQtySchema }))
      .max(MAX_LINES)
      .default([]),
    /** Replacement only: a delivery slot (and its date) when the replacement is delivered. */
    slotId: idSchema.optional(),
    slotDate: businessDateSchema.optional(),
    note: textSchema(STAFF_NOTE_MAX).optional(),
  }),
  z.strictObject({
    decision: z.literal("reject"),
    note: textSchema(STAFF_NOTE_MAX),
  }),
]);
export type ResolveOrderProblemBody = z.input<typeof resolveOrderProblemBodySchema>;

export const orderProblemListQuerySchema = listQuerySchema({
  sort: ["reportedAt"],
  defaultSort: "-reportedAt",
  filters: {
    status: z.enum(ORDER_PROBLEM_STATUSES).optional(),
    branchId: idSchema.optional(),
    orderId: idSchema.optional(),
  },
});

export interface OrderProblemLineDto {
  readonly itemId: string;
  readonly variant: { readonly id: string; readonly sku: string; readonly name: string };
  readonly kind: OrderProblemKind;
  readonly qtyMilli: number;
  /** What staff approved (null until approved). */
  readonly approvedQtyMilli: number | null;
  readonly unitPricePaisa: number;
}

export interface OrderProblemDto {
  readonly id: string;
  readonly order: { readonly id: string; readonly number: string };
  readonly branch: { readonly id: string; readonly code: string; readonly name: string };
  readonly customer: { readonly id: string; readonly name: string };
  readonly status: OrderProblemStatus;
  /** What the customer asked for. */
  readonly requestedRemedy: OrderProblemRemedy;
  /** What was done (null until approved). */
  readonly remedy: OrderProblemRemedy | null;
  readonly lines: readonly OrderProblemLineDto[];
  readonly note: string;
  readonly photos: readonly { readonly id: string; readonly url: string }[];
  /** Reported within the window (fresh goods have the shorter one). */
  readonly windowEndsAt: string;
  readonly fresh: boolean;
  readonly reportedAt: string;
  readonly resolvedAt: string | null;
  readonly resolvedBy: { readonly id: string; readonly name: string } | null;
  readonly resolutionNote: string | null;
  /** The sale return that took the goods back (refund and wallet; replacement too). */
  readonly saleReturnId: string | null;
  readonly replacementOrder: { readonly id: string; readonly number: string } | null;
  readonly refund: {
    readonly state: OrderProblemRefundState;
    readonly amountPaisa: number;
  };
}
