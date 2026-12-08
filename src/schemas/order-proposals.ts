/**
 * PUR-14 (D-193): the buyer workbench. An order proposal keeps a branch's reorder suggestions as
 * lines, each checked for exceptions; lines without one are accepted automatically and the buyer
 * decides only the flagged ones before the proposal becomes draft purchase orders, one per
 * supplier. Safety stock, a shelf-life cap and waste and markdown feedback shape each quantity.
 */
import { z } from "zod";
import type { SaleType } from "./catalog";
import { idSchema, listQuerySchema, nullableTextSchema } from "./common";
import type { BranchRefDto, SupplierRefDto, UserRefDto } from "./purchasing";

export const ORDER_PROPOSAL_STATUSES = ["open", "converted", "cancelled"] as const;
export type OrderProposalStatus = (typeof ORDER_PROPOSAL_STATUSES)[number];
export const ORDER_PROPOSAL_STATUS_LABELS: Record<OrderProposalStatus, string> = {
  open: "Open",
  converted: "Ordered",
  cancelled: "Cancelled",
};

/** Why a line needs the buyer's eye. */
export const ORDER_PROPOSAL_EXCEPTIONS = [
  "out_of_stock",
  "no_supplier",
  "no_cost",
  "no_sales_history",
  "shelf_life_capped",
  "high_waste",
  "marked_down",
  "large_order",
  "forecast_gap",
  "below_minimum_order",
] as const;
export type OrderProposalException = (typeof ORDER_PROPOSAL_EXCEPTIONS)[number];
export const ORDER_PROPOSAL_EXCEPTION_LABELS: Record<OrderProposalException, string> = {
  out_of_stock: "Out of stock",
  no_supplier: "No supplier",
  no_cost: "No known cost",
  no_sales_history: "No sales history (ordered to the minimum)",
  shelf_life_capped: "Cut to what sells within its shelf life",
  high_waste: "High waste",
  marked_down: "Marked down recently",
  large_order: "Large order value",
  forecast_gap: "Forecast and sales history disagree",
  below_minimum_order: "Below the supplier's minimum order",
};

/** `auto`: no exception, accepted as proposed; `pending`: flagged and not yet decided. */
export const ORDER_PROPOSAL_DECISIONS = ["auto", "pending", "accepted", "rejected"] as const;
export type OrderProposalDecision = (typeof ORDER_PROPOSAL_DECISIONS)[number];

const MAX_NOTE = 500;
const MAX_QTY_MILLI = 100_000_000;

export const createOrderProposalBodySchema = z.strictObject({
  /** The proposal's id: also the idempotency key. */
  id: idSchema,
  branchId: idSchema.optional(),
  supplierId: idSchema.optional(),
});

export const decideOrderProposalLineBodySchema = z
  .strictObject({
    decision: z.enum(["accepted", "rejected"]),
    /** The quantity to order when accepting; the proposed quantity when left out. */
    qtyMilli: z.int().min(1).max(MAX_QTY_MILLI).optional(),
    note: nullableTextSchema(MAX_NOTE).default(null),
  })
  .refine((body) => body.decision === "accepted" || body.qtyMilli === undefined, {
    error: "A rejected line has no quantity",
    path: ["qtyMilli"],
  });

export const orderProposalListQuerySchema = listQuerySchema({
  sort: ["createdAt"],
  defaultSort: "-createdAt",
  filters: {
    branchId: idSchema.optional(),
    status: z.enum(ORDER_PROPOSAL_STATUSES).optional(),
  },
});

export const orderProposalLinesQuerySchema = z.strictObject({
  /** Only the lines with an exception (the review queue). */
  exceptions: z.enum(["true", "false"]).optional(),
});

export const orderProposalLineParamsSchema = z.strictObject({
  id: idSchema,
  lineNo: z.coerce.number().int().min(1).max(100_000),
});

export interface OrderProposalLineDto {
  readonly lineNo: number;
  readonly variant: {
    readonly id: string;
    readonly sku: string;
    readonly name: string;
    /** The base unit ("kg", "pcs"); quantities are milli-units of it. Always set by the API. */
    readonly unitCode?: string;
    /** `weight` and `volume` allow fractions. Always set by the API. */
    readonly saleType?: SaleType;
  };
  readonly supplier: SupplierRefDto | null;
  readonly onHandMilli: number;
  readonly onOrderMilli: number;
  readonly dailySalesMilli: number;
  readonly dailySource: "forecast" | "history";
  /** The plain sales average, beside the forecast. */
  readonly historyDailyMilli: number;
  readonly leadTimeDays: number;
  readonly safetyStockMilli: number;
  /** What the reorder rule asks for, before the cap and feedback. */
  readonly suggestedQtyMilli: number;
  /** The most that sells within the shelf life, less what is held and on order. */
  readonly shelfLifeCapMilli: number | null;
  /** Written off (damage, expiry, destruction) per unit sold, basis points. */
  readonly wasteBp: number;
  readonly markdowns: number;
  /** How much waste and markdowns lowered the order, basis points. */
  readonly feedbackBp: number;
  readonly proposedQtyMilli: number;
  readonly packFactorMilli: number | null;
  readonly minOrderMilli: number | null;
  readonly lastCostPaisa: number | null;
  readonly estimatedCostPaisa: number | null;
  readonly exceptions: readonly OrderProposalException[];
  readonly decision: OrderProposalDecision;
  /** What will be ordered: the proposed quantity, or the buyer's. */
  readonly finalQtyMilli: number | null;
  readonly note: string | null;
  readonly decidedBy: UserRefDto | null;
  readonly decidedAt: string | null;
  readonly purchaseOrder: { readonly id: string; readonly number: string | null } | null;
}

export interface OrderProposalDto {
  readonly id: string;
  readonly branch: BranchRefDto;
  readonly supplier: SupplierRefDto | null;
  readonly status: OrderProposalStatus;
  readonly lineCount: number;
  readonly exceptionCount: number;
  readonly pendingCount: number;
  readonly estimatedCostPaisa: number;
  readonly createdAt: string;
  readonly createdBy: UserRefDto;
  readonly convertedAt: string | null;
  readonly convertedBy: UserRefDto | null;
}

export interface OrderProposalDetailDto extends OrderProposalDto {
  readonly lines: readonly OrderProposalLineDto[];
}
