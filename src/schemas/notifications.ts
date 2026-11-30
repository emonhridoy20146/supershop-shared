import { z } from "zod";
import { idSchema, listQuerySchema, textSchema } from "./common";

/**
 * NTF-03 notification centre, ADM-02 approval inbox, CUS-06 duplicate customers (phase 4).
 */

export const notificationListQuerySchema = listQuerySchema({
  sort: ["createdAt"],
  defaultSort: "-createdAt",
  filters: {
    unread: z
      .enum(["true", "false"])
      .transform((value) => value === "true")
      .optional(),
    type: z.string().trim().min(1).max(60).optional(),
  },
});

export interface NotificationDto {
  readonly id: string;
  readonly type: string;
  readonly title: string;
  readonly body: string | null;
  readonly link: string | null;
  readonly branch: { readonly id: string; readonly code: string; readonly name: string } | null;
  readonly data: Readonly<Record<string, unknown>> | null;
  readonly createdAt: string;
  readonly readAt: string | null;
}

export const markNotificationsReadBodySchema = z.strictObject({
  /** These notifications, or every one the user can see when left out. */
  ids: z.array(idSchema).min(1).max(500).optional(),
});

// ADM-02 ----------------------------------------------------------------------------------------

export const APPROVAL_KINDS = [
  "adjustment",
  "destruction",
  "stock_count",
  "purchase_order",
  "transfer",
  "sale_review",
] as const;
export type ApprovalKind = (typeof APPROVAL_KINDS)[number];

export const APPROVAL_KIND_LABELS: Readonly<Record<ApprovalKind, string>> = {
  adjustment: "Stock adjustment",
  destruction: "Destruction of goods",
  stock_count: "Stock count to post",
  purchase_order: "Purchase order",
  transfer: "Transfer to dispatch",
  sale_review: "Offline bill to review",
};

export const approvalInboxQuerySchema = z.strictObject({
  branchId: idSchema.optional(),
  kind: z.enum(APPROVAL_KINDS).optional(),
});

export interface ApprovalItemDto {
  readonly kind: ApprovalKind;
  readonly id: string;
  readonly number: string | null;
  readonly branch: { readonly id: string; readonly code: string; readonly name: string };
  readonly summary: string;
  readonly amountPaisa: number | null;
  readonly requestedBy: { readonly id: string; readonly name: string } | null;
  readonly requestedAt: string;
  /** The caller asked for it: a second person must approve. */
  readonly ownRequest: boolean;
  readonly link: string;
}

export interface ApprovalInboxDto {
  readonly items: readonly ApprovalItemDto[];
  readonly counts: Readonly<Partial<Record<ApprovalKind, number>>>;
  readonly total: number;
}

// CUS-06 ----------------------------------------------------------------------------------------

export const customerDuplicatesQuerySchema = z.strictObject({
  /** How alike two names must be (pg_trgm similarity in hundredths). */
  minSimilarity: z.coerce.number().int().min(30).max(100).default(60),
});

export interface CustomerDuplicateDto {
  readonly customers: readonly [CustomerMergeSideDto, CustomerMergeSideDto];
  /** 0–100. */
  readonly score: number;
  readonly reasons: readonly ("same_name" | "similar_name" | "same_email" | "same_phone_digits")[];
}

export interface CustomerMergeSideDto {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly phone: string | null;
  readonly email: string | null;
  readonly createdAt: string;
  readonly points: number;
  readonly storeCreditPaisa: number;
  readonly creditBalancePaisa: number | null;
}

/** Merges `sourceId` into the customer in the path; the source is closed, never deleted. */
export const mergeCustomerBodySchema = z.strictObject({
  sourceId: idSchema,
  reason: textSchema(300),
});
