/**
 * PUR-15 (D-194): open-to-buy budgets and allocation plans.
 *
 * - A budget caps what a month may buy, company-wide or for a branch, for all goods or a category
 *   (with the categories below it). Spent = approved purchase orders dated in the month plus
 *   goods received without an order; approving an order past a budget is held by
 *   `purchasing.otbControl`.
 * - An allocation plan is the buyer's push: quantities of SKUs from a warehouse or DC to branches,
 *   released as one requested transfer per branch.
 */
import { z } from "zod";
import type { SaleType } from "./catalog";
import { idSchema, ifUnmodifiedSinceSchema, listQuerySchema, nullableTextSchema } from "./common";
import { yearMonthSchema } from "./finance";
import type { BranchRefDto, UserRefDto } from "./purchasing";
import { ALLOCATION_PLAN_STATUSES } from "../constants/open-to-buy";
export { ALLOCATION_PLAN_STATUSES } from "../constants/open-to-buy";

const MAX_NOTE = 500;
const MAX_LINES = 2000;
const MAX_QTY_MILLI = 100_000_000;

export const createOtbBudgetBodySchema = z.strictObject({
  id: idSchema,
  period: yearMonthSchema,
  /** Null: every branch together. */
  branchId: idSchema.nullable().default(null),
  /** Null: all goods; otherwise the category and those below it. */
  categoryId: idSchema.nullable().default(null),
  budgetPaisa: z.int().min(1).max(Number.MAX_SAFE_INTEGER),
  notes: nullableTextSchema(MAX_NOTE).default(null),
});

export const updateOtbBudgetBodySchema = z.strictObject({
  budgetPaisa: z.int().min(1).max(Number.MAX_SAFE_INTEGER).optional(),
  notes: nullableTextSchema(MAX_NOTE).optional(),
  ifUnmodifiedSince: ifUnmodifiedSinceSchema,
});

export const otbBudgetListQuerySchema = listQuerySchema({
  sort: ["period", "createdAt"],
  defaultSort: "-period",
  filters: {
    period: yearMonthSchema.optional(),
    branchId: idSchema.optional(),
  },
});

export interface OtbBudgetDto {
  readonly id: string;
  readonly period: string;
  readonly branch: BranchRefDto | null;
  readonly category: { readonly id: string; readonly name: string } | null;
  readonly budgetPaisa: number;
  /** Approved purchase orders dated in the month (open and received). */
  readonly orderedPaisa: number;
  /** Goods received in the month without a purchase order. */
  readonly receivedDirectPaisa: number;
  readonly spentPaisa: number;
  /** Negative when over budget. */
  readonly remainingPaisa: number;
  readonly notes: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

/** A budget an order would break, as given back when approving is held. */
export interface OtbBreachDto {
  readonly budgetId: string;
  readonly period: string;
  readonly branchId: string | null;
  readonly categoryId: string | null;
  readonly budgetPaisa: number;
  readonly spentPaisa: number;
  readonly orderPaisa: number;
}
export type AllocationPlanStatus = (typeof ALLOCATION_PLAN_STATUSES)[number];

const allocationLineSchema = z.strictObject({
  variantId: idSchema,
  toBranchId: idSchema,
  qtyMilli: z.int().min(1).max(MAX_QTY_MILLI),
});

function uniqueAllocations(lines: readonly z.infer<typeof allocationLineSchema>[]): boolean {
  return new Set(lines.map((line) => `${line.variantId}:${line.toBranchId}`)).size === lines.length;
}

export const createAllocationPlanBodySchema = z.strictObject({
  id: idSchema,
  sourceBranchId: idSchema,
  notes: nullableTextSchema(MAX_NOTE).default(null),
  lines: z
    .array(allocationLineSchema)
    .min(1)
    .max(MAX_LINES)
    .refine(uniqueAllocations, { error: "A SKU is sent to the same branch twice; combine them" }),
});

export const updateAllocationPlanBodySchema = z.strictObject({
  notes: nullableTextSchema(MAX_NOTE).optional(),
  lines: z
    .array(allocationLineSchema)
    .min(1)
    .max(MAX_LINES)
    .refine(uniqueAllocations, { error: "A SKU is sent to the same branch twice; combine them" })
    .optional(),
  ifUnmodifiedSince: ifUnmodifiedSinceSchema,
});

/** Splits a quantity of one SKU between branches by what each sold. */
export const allocationSuggestQuerySchema = z.strictObject({
  sourceBranchId: idSchema,
  variantId: idSchema,
  qtyMilli: z.coerce.number().int().min(1).max(MAX_QTY_MILLI),
  /** Comma-separated branch ids; all active branches but the source when left out. */
  branchIds: z
    .string()
    .optional()
    .transform((value) => (value ? value.split(",").filter(Boolean) : undefined))
    .pipe(z.array(idSchema).max(500).optional()),
  days: z.coerce.number().int().min(7).max(365).default(30),
});

export interface AllocationSuggestionDto {
  readonly branch: BranchRefDto;
  readonly soldMilli: number;
  readonly onHandMilli: number;
  readonly qtyMilli: number;
}

export const allocationPlanListQuerySchema = listQuerySchema({
  sort: ["createdAt"],
  defaultSort: "-createdAt",
  filters: {
    sourceBranchId: idSchema.optional(),
    status: z.enum(ALLOCATION_PLAN_STATUSES).optional(),
  },
});

export interface AllocationPlanLineDto {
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
  readonly toBranch: BranchRefDto;
  readonly qtyMilli: number;
  readonly transfer: { readonly id: string; readonly number: string | null } | null;
}

export interface AllocationPlanDto {
  readonly id: string;
  readonly sourceBranch: BranchRefDto;
  readonly status: AllocationPlanStatus;
  readonly notes: string | null;
  readonly lineCount: number;
  readonly totalQtyMilli: number;
  readonly createdAt: string;
  readonly createdBy: UserRefDto;
  readonly updatedAt: string;
  readonly releasedAt: string | null;
  readonly releasedBy: UserRefDto | null;
  readonly lines: readonly AllocationPlanLineDto[];
}
