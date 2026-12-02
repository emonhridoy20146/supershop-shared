/**
 * The supplier portal (AUTH-05, SUP-01…06; task 5.6): staff manage a supplier's portal users,
 * and a signed-in supplier user sees only their own supplier's documents, ledger and payments.
 */
import { z } from "zod";
import {
  bdMobileSchema,
  dateRangeQueryShape,
  idSchema,
  ifUnmodifiedSinceSchema,
  isOrderedDateRange,
  ORDERED_RANGE_ERROR,
  pageQuerySchema,
  pageSizeQuerySchema,
  textSchema,
} from "./common";
import type { SupplierPaymentMethod } from "./accounting";
import { passwordSchema } from "./auth";
import type { BranchRefDto, PurchaseOrderStatus, PurchaseReturnReason } from "./purchasing";
import type { SupplierLedgerType } from "./suppliers";
import { emailSchema } from "./users";

// ---------------------------------------------------------------------------------------------
// Staff: a supplier's portal users (AUTH-05)

const hasIdentifier = (user: { phone: string | null; email: string | null }) =>
  user.phone !== null || user.email !== null;

export const createSupplierUserBodySchema = z
  .strictObject({
    id: idSchema.optional(),
    name: textSchema(80),
    phone: bdMobileSchema.nullable().default(null),
    email: emailSchema.nullable().default(null),
    /** Left out: the API generates a temporary password and returns it once. */
    password: passwordSchema.optional(),
  })
  .refine(hasIdentifier, { error: "Give a phone number or an e-mail address", path: ["phone"] });
export type CreateSupplierUserBody = z.infer<typeof createSupplierUserBodySchema>;

export const updateSupplierUserBodySchema = z.strictObject({
  name: textSchema(80).optional(),
  phone: bdMobileSchema.nullable().optional(),
  email: emailSchema.nullable().optional(),
  ifUnmodifiedSince: ifUnmodifiedSinceSchema,
});
export type UpdateSupplierUserBody = z.infer<typeof updateSupplierUserBodySchema>;

export const supplierUserParamsSchema = z.strictObject({ id: idSchema, userId: idSchema });

export const resetSupplierUserPasswordBodySchema = z.strictObject({
  password: passwordSchema.optional(),
});

export interface SupplierUserDto {
  readonly id: string;
  readonly name: string;
  readonly phone: string | null;
  readonly email: string | null;
  readonly isActive: boolean;
  readonly mustChangePassword: boolean;
  readonly lastLoginAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface CreateSupplierUserResultDto {
  readonly user: SupplierUserDto;
  /** Only when the API generated the password: shown once, never stored in clear. */
  readonly temporaryPassword?: string;
}

// ---------------------------------------------------------------------------------------------
// Supplier: queries

export const portalListQuerySchema = z.strictObject({
  page: pageQuerySchema,
  pageSize: pageSizeQuerySchema,
});

/** Orders the supplier sees: never drafts (they were never sent). */
export const PORTAL_PURCHASE_ORDER_STATUSES = [
  "approved",
  "partial",
  "received",
  "closed",
  "cancelled",
] as const satisfies readonly PurchaseOrderStatus[];

export const portalPurchaseOrderListQuerySchema = z
  .strictObject({
    page: pageQuerySchema,
    pageSize: pageSizeQuerySchema,
    status: z.enum(PORTAL_PURCHASE_ORDER_STATUSES).optional(),
    ...dateRangeQueryShape,
  })
  .refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

export const portalDateListQuerySchema = z
  .strictObject({
    page: pageQuerySchema,
    pageSize: pageSizeQuerySchema,
    ...dateRangeQueryShape,
  })
  .refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

export const PORTAL_STATEMENT_FORMATS = ["pdf", "csv"] as const;

export const portalLedgerQuerySchema = z
  .strictObject({
    ...dateRangeQueryShape,
    page: z.coerce.number().int().min(1).max(1_000_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(50),
  })
  .refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

/** The statement to download: a date range (both ends required, at most one year). */
export const portalStatementQuerySchema = z
  .strictObject({
    from: dateRangeQueryShape.from.unwrap(),
    to: dateRangeQueryShape.to.unwrap(),
    format: z.enum(PORTAL_STATEMENT_FORMATS).default("pdf"),
  })
  .refine(isOrderedDateRange, ORDERED_RANGE_ERROR)
  .refine(
    (range) =>
      Date.parse(`${range.to}T00:00:00Z`) - Date.parse(`${range.from}T00:00:00Z`) <=
      366 * 86_400_000,
    { error: "Choose at most one year", path: ["to"] },
  );

// ---------------------------------------------------------------------------------------------
// Supplier: responses. Prices and amounts are the supplier's own; nothing about the shop's
// selling prices, margins, customers or staff is shown (docs/06 §3, §8).

export interface PortalSupplierDto {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly paymentTermsDays: number;
  /** SUP-06: the owner lets this supplier see stock and sales of its products. */
  readonly showStock: boolean;
}

/** SUP-01 */
export interface PortalDashboardDto {
  readonly supplier: PortalSupplierDto;
  /** What the shop owes the supplier. */
  readonly balancePaisa: number;
  /** Open bills past their due date (bill date + payment terms). */
  readonly overduePaisa: number;
  readonly overdueBills: number;
  readonly openBills: number;
  /** Payments not yet applied to a bill. */
  readonly advancePaisa: number;
  readonly openOrders: number;
  readonly lastPayment: {
    readonly id: string;
    readonly number: string;
    readonly businessDate: string;
    readonly amountPaisa: number;
    readonly method: SupplierPaymentMethod;
  } | null;
}

export interface PortalLineVariantDto {
  readonly sku: string;
  readonly name: string;
  readonly productName: string;
  readonly unitCode: string;
  /** The supplier's own code for the product, when recorded. */
  readonly supplierSku: string | null;
}

export interface PortalPurchaseOrderListItemDto {
  readonly id: string;
  readonly number: string;
  readonly status: PurchaseOrderStatus;
  readonly branch: BranchRefDto;
  readonly orderDate: string;
  readonly expectedDate: string | null;
  readonly lineCount: number;
  readonly totalPaisa: number;
}

export interface PortalPurchaseOrderDto extends PortalPurchaseOrderListItemDto {
  readonly notes: string | null;
  readonly subtotalPaisa: number;
  readonly lines: readonly {
    readonly lineNo: number;
    readonly variant: PortalLineVariantDto;
    readonly pack: { readonly unitCode: string; readonly factorMilli: number } | null;
    readonly qtyMilli: number;
    readonly receivedMilli: number;
    readonly costPaisa: number;
    readonly lineTotalPaisa: number;
  }[];
  readonly receipts: readonly {
    readonly id: string;
    readonly number: string;
    readonly businessDate: string;
  }[];
  readonly cancelledAt: string | null;
  readonly cancelReason: string | null;
}

export interface PortalGoodsReceiptListItemDto {
  readonly id: string;
  readonly number: string;
  readonly branch: BranchRefDto;
  readonly purchaseOrder: { readonly id: string; readonly number: string | null } | null;
  readonly supplierInvoiceNo: string | null;
  readonly businessDate: string;
  readonly lineCount: number;
  readonly totalPaisa: number;
}

export interface PortalGoodsReceiptDto extends PortalGoodsReceiptListItemDto {
  readonly supplierInvoiceDate: string | null;
  readonly mushakNo: string | null;
  readonly subtotalPaisa: number;
  readonly discountPaisa: number;
  readonly chargesPaisa: number;
  readonly vatPaisa: number;
  /** Payments applied to this bill and posted returns against it. */
  readonly paidPaisa: number;
  readonly returnedPaisa: number;
  readonly dueDate: string;
  readonly lines: readonly {
    readonly lineNo: number;
    readonly variant: PortalLineVariantDto;
    readonly qtyMilli: number;
    readonly freeQtyMilli: number;
    readonly returnedMilli: number;
    readonly costPaisa: number;
    readonly vatPaisa: number;
    readonly lineTotalPaisa: number;
    readonly batchNo: string | null;
    readonly expiryDate: string | null;
  }[];
}

export interface PortalPurchaseReturnListItemDto {
  readonly id: string;
  readonly number: string;
  readonly branch: BranchRefDto;
  readonly goodsReceipt: { readonly id: string; readonly number: string | null } | null;
  readonly reason: PurchaseReturnReason;
  readonly businessDate: string;
  readonly lineCount: number;
  readonly totalPaisa: number;
}

export interface PortalPurchaseReturnDto extends PortalPurchaseReturnListItemDto {
  readonly vatPaisa: number;
  readonly lines: readonly {
    readonly lineNo: number;
    readonly variant: PortalLineVariantDto;
    readonly batchNo: string | null;
    readonly expiryDate: string | null;
    readonly qtyMilli: number;
    readonly costPaisa: number;
    readonly lineTotalPaisa: number;
  }[];
}

/** SUP-04 */
export interface PortalPaymentDto {
  readonly id: string;
  readonly number: string;
  readonly branch: BranchRefDto;
  readonly businessDate: string;
  readonly method: SupplierPaymentMethod;
  readonly amountPaisa: number;
  readonly unallocatedPaisa: number;
  readonly reference: string | null;
  readonly cheque: { readonly number: string; readonly status: string } | null;
  readonly voided: boolean;
  readonly allocations: readonly {
    readonly goodsReceiptId: string;
    readonly number: string | null;
    readonly supplierInvoiceNo: string | null;
    readonly amountPaisa: number;
  }[];
}

/** SUP-03: the supplier's ledger for a range (the shop's view of the account). */
export interface PortalLedgerDto {
  readonly supplier: { readonly id: string; readonly code: string; readonly name: string };
  readonly from: string | null;
  readonly to: string | null;
  readonly openingBalancePaisa: number;
  readonly closingBalancePaisa: number;
  readonly entries: readonly {
    readonly id: string;
    readonly businessDate: string;
    readonly type: SupplierLedgerType;
    readonly branch: { readonly id: string; readonly code: string } | null;
    readonly ref: {
      readonly type: string;
      readonly id: string;
      readonly number: string | null;
    } | null;
    readonly debitPaisa: number;
    readonly creditPaisa: number;
    readonly balanceAfterPaisa: number;
    readonly note: string | null;
  }[];
}

/** SUP-06: stock and the last 30 days' sales of the supplier's products, all branches together. */
export interface PortalProductDto {
  readonly variantId: string;
  readonly sku: string;
  readonly name: string;
  readonly productName: string;
  readonly unitCode: string;
  readonly supplierSku: string | null;
  readonly stockMilli: number;
  readonly sold30DaysMilli: number;
}
