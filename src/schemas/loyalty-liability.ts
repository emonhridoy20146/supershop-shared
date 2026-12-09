/**
 * FIN-15 (D-205): IFRS 15 loyalty accounting. Points are a separate performance obligation: part
 * of a sale's revenue is deferred as a contract liability when points are earned, and recognised
 * when they are redeemed (and as breakage when they lapse).
 *
 * The documents keep their simple bookings (a points payment debits "loyalty points redeemed" at
 * face value; change kept as points credits it). Each business day a measurement run — portfolio
 * method (IFRS 15 practical expedient) — books one journal that:
 *
 * 1. Moves that day's face-value points bookings on sales and returns from "loyalty points
 *    redeemed" to sales (they are not an expense under IFRS 15).
 * 2. Defers revenue for points earned with sales, at the relative stand-alone selling price:
 *    per point `value × r ÷ (1 + s)`, where `value` is the redemption value, `r` the expected
 *    redemption rate and `s` the points' stand-alone price as a share of the price paid.
 *    Free points (referrals, points added by hand) are a marketing cost at `value × r`; change
 *    kept as points is the customer's money, a liability at face value.
 * 3. Releases the liability at the pool's carrying value per point: to revenue on redemption
 *    (grossed up by `1 ÷ r`, so expected breakage is recognised as points are redeemed) and on
 *    points taken back by a return; to breakage income when points expire; and in full once no
 *    points are left.
 */
import { z } from "zod";
import { businessDateSchema, isOrderedDateRange, ORDERED_RANGE_ERROR } from "./common";
export { deferredRevenueFor, measureLoyaltyDay } from "../constants/loyalty-liability";

/** One day's points movements and the face-value bookings to move. */
export interface LoyaltyDayInput {
  /** Points outstanding and the liability carried at the end of the previous day. */
  readonly openingPoints: number;
  readonly openingLiabilityPaisa: number;
  /** True for the first run: the outstanding points are recognised as a liability now. */
  readonly firstRun: boolean;
  readonly movements: {
    /** Earned with a sale (revenue is deferred). */
    readonly earnedWithSales: number;
    /** Earned without a sale (referral bonuses) and added by hand. */
    readonly granted: number;
    /** Change kept as points (+) and taken back when the sale is voided (−, as a count). */
    readonly changeIn: number;
    readonly changeOut: number;
    readonly redeemed: number;
    /** Given back on a return of a sale paid with points. */
    readonly restored: number;
    /** Earned points taken back on a return. */
    readonly reversed: number;
    readonly expired: number;
    /** Taken off by hand. */
    readonly removed: number;
  };
  /** Net face value booked to "loyalty points redeemed" by sales and returns that day. */
  readonly faceValuePaisa: number;
  readonly settings: {
    readonly redeemValuePaisa: number;
    readonly expectedRedemptionBp: number;
    readonly pointsPerUnit: number;
    readonly earnUnitPaisa: number;
  };
}

export interface LoyaltyDayResult {
  readonly closingPoints: number;
  readonly closingLiabilityPaisa: number;
  /** Dr loyalty expense / Cr liability: the first run's outstanding points. */
  readonly openingRecognisedPaisa: number;
  /** Dr sales / Cr liability: revenue deferred for points earned with sales. */
  readonly deferredPaisa: number;
  /** Dr loyalty expense / Cr liability: free points. */
  readonly grantedPaisa: number;
  /** Dr sales / Cr liability: change kept as points (net of change taken back). */
  readonly changePaisa: number;
  /** Dr liability / Cr sales: revenue recognised on redemption, net of points restored. */
  readonly releasedPaisa: number;
  /** Dr liability / Cr sales: deferral undone for points taken back by returns. */
  readonly reversedPaisa: number;
  /** Dr liability / Cr loyalty breakage. */
  readonly breakagePaisa: number;
  /** Dr liability / Cr loyalty expense: points taken off by hand. */
  readonly removedPaisa: number;
  /** Dr sales / Cr loyalty expense (negative: the other way). */
  readonly reclassifiedPaisa: number;
}

// API --------------------------------------------------------------------------------------------

export const runLoyaltyLiabilityBodySchema = z.strictObject({
  /** Measure every day not yet measured up to this day (default: yesterday). */
  through: businessDateSchema.optional(),
});

export const loyaltyLiabilityQuerySchema = z
  .strictObject({
    from: businessDateSchema.optional(),
    to: businessDateSchema.optional(),
  })
  .refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

export interface LoyaltyLiabilityRunDto {
  readonly businessDate: string;
  readonly openingPoints: number;
  readonly closingPoints: number;
  readonly openingLiabilityPaisa: number;
  readonly closingLiabilityPaisa: number;
  readonly movements: LoyaltyDayInput["movements"];
  readonly result: Omit<LoyaltyDayResult, "closingPoints" | "closingLiabilityPaisa">;
  readonly expectedRedemptionBp: number;
  readonly journalEntryId: string | null;
  readonly createdAt: string;
}

export interface LoyaltyLiabilityDto {
  readonly enabled: boolean;
  /** Where the latest run left it; null before the first run. */
  readonly measuredThrough: string | null;
  readonly liabilityPaisa: number;
  readonly outstandingPoints: number;
  readonly runs: readonly LoyaltyLiabilityRunDto[];
}
