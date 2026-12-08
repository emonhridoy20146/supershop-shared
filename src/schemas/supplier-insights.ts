/**
 * Supplier portal insights (7.E13, D-211): what the shop shares with a supplier about its own
 * products — sell-through by branch and day and near-expiry stock (SUP-11, only while the owner
 * shares stock and sales), the results of the promotions it funds and its bill-back claims
 * (SUP-12), its own scorecard (SUP-15) and, when the owner shares it, the demand forecast and the
 * open order plan (SUP-18). Quantities only: the shop's selling prices, margins and other
 * suppliers' figures never reach the portal.
 */
import { z } from "zod";
import { businessDaysBetween } from "../dates";
import type { BranchRefDto } from "./purchasing";
import {
  businessDateSchema,
  dateRangeQueryShape,
  idSchema,
  isOrderedDateRange,
  ORDERED_RANGE_ERROR,
  pageQuerySchema,
  pageSizeQuerySchema,
} from "./common";
import type { FunderClaimStatus } from "./funder-claims";
import type { OrderProposalDecision } from "./order-proposals";
import type { PromotionFundingSource, PromotionType } from "./promotions";
import type { SupplierScorecardRowDto, SupplierScoreWeights } from "./analytics";

/** Longest sell-through period (a quarter). */
export const PORTAL_SELL_THROUGH_MAX_DAYS = 92;
/** Default sell-through period when none is asked for: the last four weeks. */
export const PORTAL_SELL_THROUGH_DEFAULT_DAYS = 28;
/** Longest promotion-results or scorecard period (a year). */
export const PORTAL_INSIGHT_MAX_DAYS = 366;
/** Forecast days a supplier may see ahead (the forecast's own horizon is at most this). */
export const PORTAL_FORECAST_MAX_DAYS = 28;
export const PORTAL_FORECAST_DEFAULT_DAYS = 14;
const NEAR_EXPIRY_MAX_DAYS = 365;

/** A period no longer than `maxDays` (inclusive), `from` on or before `to`. */
function boundedPeriod(maxDays: number) {
  return (query: { from?: string | undefined; to?: string | undefined }, ctx: z.RefinementCtx) => {
    if (query.from === undefined || query.to === undefined) return;
    if (query.to < query.from) {
      ctx.addIssue({ code: "custom", path: ["to"], message: "The period ends before it starts" });
    } else if (businessDaysBetween(query.from, query.to) >= maxDays) {
      ctx.addIssue({ code: "custom", path: ["from"], message: `Choose at most ${maxDays} days` });
    }
  };
}

// SUP-11 -----------------------------------------------------------------------------------------

export const portalSellThroughQuerySchema = z
  .strictObject({
    ...dateRangeQueryShape,
    branchId: idSchema.optional(),
    variantId: idSchema.optional(),
  })
  .superRefine(boundedPeriod(PORTAL_SELL_THROUGH_MAX_DAYS));
export type PortalSellThroughQuery = z.input<typeof portalSellThroughQuerySchema>;

export interface PortalVariantRefDto {
  readonly id: string;
  readonly sku: string;
  readonly name: string;
  readonly productName: string;
  readonly unitCode: string;
  readonly supplierSku: string | null;
}

export interface PortalSellThroughDayDto {
  readonly date: string;
  readonly branch: BranchRefDto;
  readonly soldMilli: number;
  /** Returned by customers that day (whenever bought). */
  readonly returnedMilli: number;
  readonly netMilli: number;
}

export interface PortalSellThroughBranchDto {
  readonly branch: BranchRefDto;
  readonly netMilli: number;
  readonly stockMilli: number;
  /** Net sold ÷ (net sold + stock now); null when both are zero. */
  readonly sellThroughBp: number | null;
}

export interface PortalSellThroughVariantDto {
  readonly variant: PortalVariantRefDto;
  readonly netMilli: number;
  readonly stockMilli: number;
  readonly sellThroughBp: number | null;
}

export interface PortalSellThroughDto {
  readonly from: string;
  readonly to: string;
  /** One row per branch and day with any sale or return, by date then branch. */
  readonly days: readonly PortalSellThroughDayDto[];
  readonly branches: readonly PortalSellThroughBranchDto[];
  readonly variants: readonly PortalSellThroughVariantDto[];
}

export const portalNearExpiryQuerySchema = z.strictObject({
  /** Default: the shop's `inventory.nearExpiryDays`. */
  withinDays: z.coerce.number().int().min(1).max(NEAR_EXPIRY_MAX_DAYS).optional(),
  branchId: idSchema.optional(),
});
export type PortalNearExpiryQuery = z.input<typeof portalNearExpiryQuerySchema>;

export interface PortalNearExpiryRowDto {
  readonly branch: BranchRefDto;
  readonly variant: PortalVariantRefDto;
  readonly batchNo: string | null;
  readonly expiryDate: string;
  /** Negative once expired. */
  readonly daysLeft: number;
  readonly expired: boolean;
  readonly qtyMilli: number;
}

export interface PortalNearExpiryDto {
  readonly asOf: string;
  readonly withinDays: number;
  readonly rows: readonly PortalNearExpiryRowDto[];
}

// SUP-12 -----------------------------------------------------------------------------------------

export const portalPromotionResultsQuerySchema = z
  .strictObject({ ...dateRangeQueryShape })
  .superRefine(boundedPeriod(PORTAL_INSIGHT_MAX_DAYS));
export type PortalPromotionResultsQuery = z.input<typeof portalPromotionResultsQuerySchema>;

export interface PortalPromotionResultDto {
  readonly promotion: { readonly id: string; readonly name: string; readonly type: PromotionType };
  readonly fundingSource: PromotionFundingSource;
  readonly funderShareBp: number;
  readonly startsAt: string;
  readonly endsAt: string | null;
  readonly isActive: boolean;
  readonly campaignCapPaisa: number | null;
  readonly perCustomerCapPaisa: number | null;
  /** The part of the period the promotion ran (up to today). */
  readonly from: string;
  readonly to: string;
  readonly days: number;
  readonly bills: number;
  readonly discountPaisa: number;
  /** The supplier's share of the discount in the period, before returns. */
  readonly fundedPaisa: number;
  /** The share given back on customer returns in the period. */
  readonly givenBackPaisa: number;
  readonly qtyMilli: number;
  /** All sales of the promoted products per day: before it started and while it ran. */
  readonly baselineDailyMilli: number;
  readonly dailyMilli: number;
  readonly upliftBp: number | null;
  /** Since the promotion started: funded less given back, what was billed, and the rest. */
  readonly fundedToDatePaisa: number;
  readonly claimedToDatePaisa: number;
  readonly unclaimedPaisa: number;
  /** What is left of the campaign cap (null: no cap). */
  readonly capLeftPaisa: number | null;
}

export const portalFunderClaimListQuerySchema = z
  .strictObject({
    page: pageQuerySchema,
    pageSize: pageSizeQuerySchema,
    ...dateRangeQueryShape,
  })
  .refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

export interface PortalFunderClaimDto {
  readonly id: string;
  readonly number: string;
  readonly branch: BranchRefDto;
  readonly source: Exclude<PromotionFundingSource, "shop">;
  readonly periodFrom: string;
  readonly periodTo: string;
  readonly claimedPaisa: number;
  readonly receivedPaisa: number;
  readonly writtenOffPaisa: number;
  readonly status: FunderClaimStatus;
  /** The supplier claim (SRM-05) it was billed through, which the supplier answers. */
  readonly supplierClaimId: string | null;
  readonly lineCount: number;
  readonly createdAt: string;
}

export interface PortalFunderClaimLineDto {
  readonly lineNo: number;
  readonly businessDate: string;
  /** The sale or return the line comes from. */
  readonly documentNumber: string;
  readonly promotion: { readonly id: string; readonly name: string } | null;
  readonly amountPaisa: number;
}

export interface PortalFunderClaimDetailDto extends PortalFunderClaimDto {
  readonly lines: readonly PortalFunderClaimLineDto[];
}

// SUP-15 -----------------------------------------------------------------------------------------

export const portalScorecardQuerySchema = z
  .strictObject({ from: businessDateSchema.optional(), to: businessDateSchema.optional() })
  .superRefine(boundedPeriod(PORTAL_INSIGHT_MAX_DAYS));
export type PortalScorecardQuery = z.input<typeof portalScorecardQuerySchema>;

export interface PortalScorecardMonthDto {
  /** First and last day of the month inside the period. */
  readonly from: string;
  readonly to: string;
  readonly score: number | null;
  readonly onTimeBp: number | null;
  readonly fillRateBp: number | null;
  readonly rejectBp: number | null;
}

export interface PortalScorecardDto {
  readonly from: string;
  readonly to: string;
  /** Null when the supplier had no due order, receipt, return or claim in the period. */
  readonly card: Omit<SupplierScorecardRowDto, "supplier"> | null;
  readonly weights: SupplierScoreWeights;
  readonly months: readonly PortalScorecardMonthDto[];
}

// SUP-18 -----------------------------------------------------------------------------------------

export const portalForecastQuerySchema = z.strictObject({
  days: z.coerce
    .number()
    .int()
    .min(1)
    .max(PORTAL_FORECAST_MAX_DAYS)
    .default(PORTAL_FORECAST_DEFAULT_DAYS),
  branchId: idSchema.optional(),
  variantId: idSchema.optional(),
});
export type PortalForecastQuery = z.input<typeof portalForecastQuerySchema>;

export interface PortalForecastRowDto {
  readonly variant: PortalVariantRefDto;
  readonly branch: BranchRefDto;
  readonly totalMilli: number;
  readonly days: readonly { readonly date: string; readonly qtyMilli: number }[];
}

export interface PortalForecastDto {
  readonly from: string;
  readonly to: string;
  readonly rows: readonly PortalForecastRowDto[];
}

export interface PortalOrderPlanLineDto {
  readonly lineNo: number;
  readonly variant: PortalVariantRefDto;
  /** The buyer's quantity once decided, else the proposal's. */
  readonly qtyMilli: number;
  readonly decision: OrderProposalDecision;
  readonly leadTimeDays: number;
  readonly packFactorMilli: number | null;
}

export interface PortalOrderPlanDto {
  /** Open order proposals naming this supplier, newest first: what the shop expects to order. */
  readonly proposals: readonly {
    readonly id: string;
    readonly branch: BranchRefDto;
    readonly createdAt: string;
    readonly totalQtyMilli: number;
    readonly lines: readonly PortalOrderPlanLineDto[];
  }[];
}
