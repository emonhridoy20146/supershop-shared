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

const BASIS_POINTS = 10_000;
/** BigInt halves and signs for rounding. */
const TWO = BigInt(2);
const ZERO = BigInt(0);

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

/** round(a × b ÷ c), half away from zero, without leaving integers. */
function mulDiv(a: number, b: number, c: number): number {
  if (c === 0) return 0;
  const numerator = BigInt(a) * BigInt(b);
  const divisor = BigInt(c);
  const half = divisor / TWO;
  const negative = numerator < ZERO;
  const magnitude = negative ? -numerator : numerator;
  const rounded = (magnitude + half) / divisor;
  return Number(negative ? -rounded : rounded);
}

/**
 * Revenue deferred for `points` earned with sales: `value × r ÷ (1 + s)` each, where
 * s = value × r × pointsPerUnit ÷ earnUnit.
 */
export function deferredRevenueFor(points: number, settings: LoyaltyDayInput["settings"]): number {
  const { redeemValuePaisa: value, expectedRedemptionBp: rate } = settings;
  // points × value × r ÷ (1 + s) = points × value × rBp × earnUnit ÷ (10 000 × earnUnit +
  // value × rBp × ppu), rounded half up.
  const numerator = BigInt(points) * BigInt(value) * BigInt(rate) * BigInt(settings.earnUnitPaisa);
  const denominator =
    BigInt(BASIS_POINTS) * BigInt(settings.earnUnitPaisa) +
    BigInt(value) * BigInt(rate) * BigInt(settings.pointsPerUnit);
  return Number((numerator * TWO + denominator) / (TWO * denominator));
}

/** The measurement of one business day (pure). */
export function measureLoyaltyDay(input: LoyaltyDayInput): LoyaltyDayResult {
  const { movements: m, settings } = input;
  const value = settings.redeemValuePaisa;
  const rate = settings.expectedRedemptionBp;
  const expected = (points: number) => mulDiv(points * value, rate, BASIS_POINTS);
  const openingRecognised = input.firstRun ? expected(input.openingPoints) : 0;
  const deferred = deferredRevenueFor(m.earnedWithSales, settings);
  const granted = expected(m.granted);
  const changeIn = m.changeIn * value;
  // Points given back on a return are valued as a redemption undone at today's deferral.
  const restored = mulDiv(deferredRevenueFor(m.restored, settings), BASIS_POINTS, rate);
  let liability =
    input.openingLiabilityPaisa + openingRecognised + deferred + granted + changeIn + restored;
  let points = input.openingPoints + m.earnedWithSales + m.granted + m.changeIn + m.restored;
  /** Releases `count` points at the pool's value per point (× `gross` basis points), capped. */
  const release = (count: number, gross = BASIS_POINTS): number => {
    if (count <= 0) return 0;
    const amount =
      points > 0 && liability > 0
        ? Math.min(liability, mulDiv(mulDiv(liability, count, points), gross, BASIS_POINTS))
        : 0;
    liability -= amount;
    points -= count;
    return amount;
  };
  const redeemed = release(m.redeemed, mulDiv(BASIS_POINTS, BASIS_POINTS, rate));
  const reversed = release(m.reversed);
  const changeOut = release(m.changeOut);
  const removed = release(m.removed);
  let breakage = release(m.expired);
  points = Math.max(points, 0);
  // Nothing left to redeem: what remains of the liability has lapsed.
  if (points === 0 && liability > 0) {
    breakage += liability;
    liability = 0;
  }
  return {
    closingPoints: points,
    closingLiabilityPaisa: liability,
    openingRecognisedPaisa: openingRecognised,
    deferredPaisa: deferred,
    grantedPaisa: granted,
    changePaisa: changeIn - changeOut,
    releasedPaisa: redeemed - restored,
    reversedPaisa: reversed,
    breakagePaisa: breakage,
    removedPaisa: removed,
    reclassifiedPaisa: input.faceValuePaisa,
  };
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
