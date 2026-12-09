/**
 * Zod-free constants of `schemas/loyalty-liability.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/loyalty-liability.ts` re-exports them.
 */
import type { LoyaltyDayInput, LoyaltyDayResult } from "../schemas/loyalty-liability";

const BASIS_POINTS = 10_000;

/** BigInt halves and signs for rounding. */
const TWO = BigInt(2);

const ZERO = BigInt(0);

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
