/**
 * The supplier portal (AUTH-05, SUP-01…06; task 5.6): staff manage a supplier's portal users,
 * and a signed-in supplier user sees only their own supplier's documents, ledger and payments.
 */
import { z } from "zod";
import {
  bdMobileSchema,
  businessDateSchema,
  dateRangeQueryShape,
  idSchema,
  ifUnmodifiedSinceSchema,
  instantSchema,
  isOrderedDateRange,
  nonNegativePaisaSchema,
  ORDERED_RANGE_ERROR,
  pageQuerySchema,
  pageSizeQuerySchema,
  positiveMilliQtySchema,
  textSchema,
} from "./common";
import type { SupplierPaymentMethod } from "./accounting";
import { passwordSchema } from "./credentials";
import type {
  BranchRefDto,
  PurchaseOrderStatus,
  PurchaseReturnReason,
  SupplierRefDto,
  SupplierResponseDto,
} from "./purchasing";
import {
  PO_SUPPLIER_RESPONSES,
  SUPPLIER_DOCUMENT_TYPES,
  type AsnStatus,
  type SupplierDocumentType,
} from "./procurement";
import type { SupplierLedgerType } from "./suppliers";
import { emailSchema } from "./credentials";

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
  /** SUP-18 (D-211): the owner shares the forecast and order plan. Always set by the API. */
  readonly shareForecast?: boolean;
  /** SRM-09: supplies on consignment (the portal shows its settlements). Always set by the API. */
  readonly isConsignment?: boolean;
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
  /** SRM-08: the supplier's own answer. Always set by the API. */
  readonly supplierResponse?: SupplierResponseDto | null;
  /** SRM-08: each line's id, to propose changes to it. Always set by the API. */
  readonly lineIds?: readonly string[];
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

// ---------------------------------------------------------------------------------------------
// Task 6.8: the supplier answers purchase orders (SRM-08), sends advance shipping notices
// (SRM-07) and keeps its documents current (SRM-10)

/**
 * SRM-08: the supplier confirms, declines or proposes changes to an open purchase order. A
 * decline or a proposal says why; a proposal names the lines (and/or the date) it would change.
 */
export const respondPurchaseOrderBodySchema = z
  .strictObject({
    response: z.enum(PO_SUPPLIER_RESPONSES),
    note: z.string().trim().max(1000).nullable().default(null),
    expectedDate: businessDateSchema.nullable().default(null),
    lines: z
      .array(
        z
          .strictObject({
            itemId: idSchema,
            qtyMilli: positiveMilliQtySchema.nullable().default(null),
            costPaisa: nonNegativePaisaSchema.nullable().default(null),
          })
          .refine((line) => line.qtyMilli !== null || line.costPaisa !== null, {
            error: "Propose a quantity or a cost",
          }),
      )
      .max(500)
      .refine((lines) => new Set(lines.map((line) => line.itemId)).size === lines.length, {
        error: "A line is listed twice",
      })
      .default([]),
  })
  .superRefine((body, ctx) => {
    if (body.response !== "confirmed" && !body.note) {
      ctx.addIssue({ code: "custom", message: "Say why", path: ["note"] });
    }
    if (
      body.response === "changes_proposed" &&
      body.lines.length === 0 &&
      body.expectedDate === null
    ) {
      ctx.addIssue({
        code: "custom",
        message: "Propose a change to a line or the date",
        path: ["lines"],
      });
    }
    if (
      body.response !== "changes_proposed" &&
      (body.lines.length > 0 || body.expectedDate !== null)
    ) {
      ctx.addIssue({
        code: "custom",
        message: "Only a proposal changes lines or the date",
        path: ["lines"],
      });
    }
  });
export type RespondPurchaseOrderBody = z.input<typeof respondPurchaseOrderBodySchema>;

/** SRM-07: what the supplier is sending against one of its open purchase orders. */
export const createAsnBodySchema = z.strictObject({
  id: idSchema,
  purchaseOrderId: idSchema,
  expectedAt: instantSchema.nullable().default(null),
  vehicleNo: z.string().trim().min(1).max(30).nullable().default(null),
  note: z.string().trim().max(1000).nullable().default(null),
  lines: z
    .array(
      z.strictObject({
        purchaseOrderItemId: idSchema,
        qtyMilli: positiveMilliQtySchema,
        batchNo: z.string().trim().min(1).max(40).nullable().default(null),
        expiryDate: businessDateSchema.nullable().default(null),
      }),
    )
    .min(1)
    .max(500)
    .refine(
      (lines) =>
        new Set(lines.map((line) => `${line.purchaseOrderItemId}:${line.batchNo ?? ""}`)).size ===
        lines.length,
      { error: "A line and batch are listed twice" },
    ),
});
export type CreateAsnBody = z.input<typeof createAsnBodySchema>;

export const asnListQuerySchema = z.strictObject({
  page: pageQuerySchema,
  pageSize: pageSizeQuerySchema,
  status: z.enum(["submitted", "received", "cancelled"]).optional(),
  supplierId: idSchema.optional(),
  branchId: idSchema.optional(),
  purchaseOrderId: idSchema.optional(),
});
export type AsnListQuery = z.input<typeof asnListQuerySchema>;

/** Staff receive against an ASN: a draft receipt filled from it at the order's costs. */
export const receiveAsnBodySchema = z.strictObject({
  goodsReceiptId: idSchema,
  supplierInvoiceNo: z.string().trim().min(1).max(60).nullable().default(null),
  supplierInvoiceDate: businessDateSchema.nullable().default(null),
  locationId: idSchema.nullable().default(null),
});

export interface AsnDto {
  readonly id: string;
  readonly number: string;
  readonly supplier: SupplierRefDto;
  readonly branch: BranchRefDto;
  readonly purchaseOrder: { readonly id: string; readonly number: string | null };
  readonly status: AsnStatus;
  readonly expectedAt: string | null;
  readonly vehicleNo: string | null;
  readonly note: string | null;
  readonly lines: readonly {
    readonly lineNo: number;
    readonly purchaseOrderItemId: string | null;
    readonly variant: { readonly sku: string; readonly name: string; readonly productName: string };
    readonly qtyMilli: number;
    readonly batchNo: string | null;
    readonly expiryDate: string | null;
  }[];
  readonly goodsReceipt: { readonly id: string; readonly number: string | null } | null;
  readonly submittedAt: string;
}

/** SRM-10: a contract or certificate with its validity. */
export const createSupplierDocumentBodySchema = z
  .strictObject({
    id: idSchema,
    type: z.enum(SUPPLIER_DOCUMENT_TYPES),
    title: z.string().trim().min(1).max(160),
    fileId: idSchema,
    issuedOn: businessDateSchema.nullable().default(null),
    expiresOn: businessDateSchema.nullable().default(null),
  })
  .refine(
    (body) => body.issuedOn === null || body.expiresOn === null || body.expiresOn >= body.issuedOn,
    { error: "Expires before it was issued", path: ["expiresOn"] },
  );
export type CreateSupplierDocumentBody = z.input<typeof createSupplierDocumentBodySchema>;

export const SUPPLIER_DOCUMENT_STATES = ["valid", "expiring", "expired", "no_expiry"] as const;
export type SupplierDocumentState = (typeof SUPPLIER_DOCUMENT_STATES)[number];

export interface SupplierDocumentDto {
  readonly id: string;
  readonly supplier: SupplierRefDto;
  readonly type: SupplierDocumentType;
  readonly title: string;
  readonly file: { readonly id: string; readonly url: string; readonly mime: string };
  readonly issuedOn: string | null;
  readonly expiresOn: string | null;
  /** Days until it expires (negative once expired); null without an expiry. */
  readonly daysToExpiry: number | null;
  readonly state: SupplierDocumentState;
  readonly uploadedAt: string;
  /** Who added it: the supplier in the portal, or staff. */
  readonly uploadedBySupplier: boolean;
  readonly isActive: boolean;
}

export const supplierDocumentListQuerySchema = z.strictObject({
  state: z.enum(SUPPLIER_DOCUMENT_STATES).optional(),
  status: z.enum(["active", "inactive", "all"]).default("active"),
});

// ---------------------------------------------------------------------------------------------
// AUTH-12 (D-147): a supplier's main portal user manages the supplier's own sub-users.

export const PORTAL_USER_ROLES = ["supplier", "supplier_sales", "supplier_accounts"] as const;
export type PortalUserRole = (typeof PORTAL_USER_ROLES)[number];

export const createPortalUserBodySchema = z.strictObject({
  id: idSchema,
  name: textSchema(80),
  /** Required: the sign-in code is sent to it (AUTH-13). */
  phone: bdMobileSchema,
  email: emailSchema.nullable().default(null),
  role: z.enum(PORTAL_USER_ROLES),
  /** Without one a temporary password is generated and shown once. */
  password: passwordSchema.optional(),
});
export type CreatePortalUserBody = z.input<typeof createPortalUserBodySchema>;

export const updatePortalUserBodySchema = z
  .strictObject({
    name: textSchema(80).optional(),
    role: z.enum(PORTAL_USER_ROLES).optional(),
    isActive: z.boolean().optional(),
  })
  .refine((body) => Object.keys(body).length > 0, { error: "Nothing to change" });
export type UpdatePortalUserBody = z.input<typeof updatePortalUserBodySchema>;

export interface PortalUserDto {
  readonly id: string;
  readonly name: string;
  /** Masked except to the user themself. */
  readonly phone: string | null;
  readonly email: string | null;
  readonly role: PortalUserRole | null;
  readonly isActive: boolean;
  readonly lastLoginAt: string | null;
  readonly createdAt: string;
  /** Shown once, when the API generated the first password. */
  readonly temporaryPassword?: string;
}
