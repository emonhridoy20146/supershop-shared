/**
 * Loyalty points maths (docs/07-business-rules.md §9.5, §11; CUS-03, MKT-01). Pure functions; the
 * API's points ledger service writes the rows.
 */
import { addBusinessDays, isBusinessDate } from "../dates";
import type { LoyaltyRule } from "./types";

const FULL_MULTIPLIER_BP = 10_000;

function assertRule(rule: LoyaltyRule): void {
  for (const [name, value] of [
    ["earnUnitPaisa", rule.earnUnitPaisa],
    ["pointsPerUnit", rule.pointsPerUnit],
    ["redeemValuePaisa", rule.redeemValuePaisa],
    ["minRedeemPoints", rule.minRedeemPoints],
  ] as const) {
    if (!Number.isSafeInteger(value) || value <= 0) {
      throw new RangeError(`loyalty ${name} must be a positive integer`);
    }
  }
}

function assertCount(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${label} must be a non-negative integer`);
  }
}

/**
 * `floor(eligible ÷ earn unit) × points per unit`, then the tier multiplier (MKT-01), rounded
 * down. Nothing is earned on a negative or zero amount.
 */
export function pointsEarned(
  eligiblePaisa: number,
  rule: LoyaltyRule,
  multiplierBp: number = FULL_MULTIPLIER_BP,
): number {
  assertRule(rule);
  assertCount(multiplierBp, "multiplierBp");
  if (!Number.isSafeInteger(eligiblePaisa))
    throw new RangeError("eligible amount must be an integer");
  if (eligiblePaisa <= 0) return 0;
  const base = BigInt(Math.floor(eligiblePaisa / rule.earnUnitPaisa)) * BigInt(rule.pointsPerUnit);
  return Number((base * BigInt(multiplierBp)) / BigInt(FULL_MULTIPLIER_BP));
}

/** Value of redeemed points: `points × redeem value`. */
export function pointsValuePaisa(points: number, rule: LoyaltyRule): number {
  assertRule(rule);
  assertCount(points, "points");
  const value = points * rule.redeemValuePaisa;
  if (!Number.isSafeInteger(value)) throw new RangeError("points value out of range");
  return value;
}

/**
 * What a number of points pays, from the value of one point alone (the storefront's account
 * summary gives that, not the whole rule). Same arithmetic as `pointsValuePaisa`.
 */
export function pointsWorthPaisa(points: number, redeemValuePaisa: number): number {
  assertCount(points, "points");
  assertCount(redeemValuePaisa, "redeemValuePaisa");
  const value = points * redeemValuePaisa;
  if (!Number.isSafeInteger(value)) throw new RangeError("points value out of range");
  return value;
}

/**
 * POS-27 (D-195): the whole points worth exactly an amount at one point's value; null when the
 * amount is not a whole number of points (change is kept as points only in whole points).
 */
export function wholePointsFor(amountPaisa: number, redeemValuePaisa: number): number | null {
  assertCount(amountPaisa, "amountPaisa");
  assertCount(redeemValuePaisa, "redeemValuePaisa");
  if (redeemValuePaisa === 0) return null;
  const amount = BigInt(amountPaisa);
  const value = BigInt(redeemValuePaisa);
  return amount % value === 0n ? Number(amount / value) : null;
}

/**
 * The most points the customer can redeem on a bill: a multiple of the minimum, within the
 * balance, worth no more than the bill total (docs/07 §11.2).
 */
export function maxRedeemablePoints(input: {
  readonly balance: number;
  readonly totalPaisa: number;
  readonly rule: LoyaltyRule;
}): number {
  const { rule } = input;
  assertRule(rule);
  const byBalance = Math.max(0, Math.floor(input.balance));
  const byTotal = Math.max(0, Math.floor(input.totalPaisa / rule.redeemValuePaisa));
  const most = Math.min(byBalance, byTotal);
  return most - (most % rule.minRedeemPoints);
}

/** Problems with redeeming `points` (empty = fine). */
export function redemptionProblems(input: {
  readonly points: number;
  readonly balance: number;
  readonly totalPaisa: number;
  readonly rule: LoyaltyRule;
}): ("POINTS_MIN_REDEEM" | "POINTS_INSUFFICIENT" | "POINTS_EXCEED_TOTAL")[] {
  const { points, rule } = input;
  const problems: ("POINTS_MIN_REDEEM" | "POINTS_INSUFFICIENT" | "POINTS_EXCEED_TOTAL")[] = [];
  if (points % rule.minRedeemPoints !== 0) problems.push("POINTS_MIN_REDEEM");
  if (points > input.balance) problems.push("POINTS_INSUFFICIENT");
  if (pointsValuePaisa(points, rule) > input.totalPaisa) problems.push("POINTS_EXCEED_TOTAL");
  return problems;
}

/**
 * Points to take back when items are returned (§9.5): what the sale earned minus what the
 * eligible amount still kept would have earned, less what earlier returns took back. Using the
 * cumulative returned amount means several partial returns never take back more than one full one.
 */
export function pointsToReverse(input: {
  readonly earnedPoints: number;
  /** Eligible amount of the whole sale (Σ `pointsEligiblePaisa`). */
  readonly eligiblePaisa: number;
  /** Eligible amount returned so far, this return included. */
  readonly returnedEligiblePaisa: number;
  readonly alreadyReversedPoints: number;
  /** The rule and multiplier in force at the sale. */
  readonly rule: LoyaltyRule;
  readonly multiplierBp?: number;
}): number {
  assertCount(input.earnedPoints, "earnedPoints");
  assertCount(input.alreadyReversedPoints, "alreadyReversedPoints");
  const kept = Math.max(0, input.eligiblePaisa - input.returnedEligiblePaisa);
  const stillEarned = Math.min(
    input.earnedPoints,
    pointsEarned(kept, input.rule, input.multiplierBp ?? FULL_MULTIPLIER_BP),
  );
  return Math.max(0, input.earnedPoints - stillEarned - input.alreadyReversedPoints);
}

/**
 * Redeemed points given back in proportion to the amount refunded (§9.5), rounded down until the
 * whole sale is returned, when every point comes back.
 */
export function pointsToRestore(input: {
  readonly redeemedPoints: number;
  /** Value of the items of the sale (Σ line net). */
  readonly saleNetPaisa: number;
  /** Refunded so far, this return included. */
  readonly refundedPaisa: number;
  readonly alreadyRestoredPoints: number;
}): number {
  assertCount(input.redeemedPoints, "redeemedPoints");
  assertCount(input.alreadyRestoredPoints, "alreadyRestoredPoints");
  if (input.redeemedPoints === 0 || input.saleNetPaisa <= 0) return 0;
  const due =
    input.refundedPaisa >= input.saleNetPaisa
      ? input.redeemedPoints
      : Number(
          (BigInt(input.redeemedPoints) * BigInt(Math.max(0, input.refundedPaisa))) /
            BigInt(input.saleNetPaisa),
        );
  return Math.max(0, Math.min(input.redeemedPoints, due) - input.alreadyRestoredPoints);
}

/** `YYYY-MM-DD` + whole months; the 31st becomes the last day of a shorter month. */
export function addMonthsToDate(date: string, months: number): string {
  if (!isBusinessDate(date)) throw new RangeError(`invalid business date: "${date}"`);
  if (!Number.isSafeInteger(months)) throw new RangeError("months must be an integer");
  const [year = 0, month = 1, day = 1] = date.split("-").map(Number);
  const index = year * 12 + (month - 1) + months;
  const targetYear = Math.floor(index / 12);
  const targetMonth = index - targetYear * 12 + 1;
  const lastDay = new Date(Date.UTC(targetYear, targetMonth, 0)).getUTCDate();
  const iso = `${String(targetYear).padStart(4, "0")}-${String(targetMonth).padStart(2, "0")}-${String(
    Math.min(day, lastDay),
  ).padStart(2, "0")}`;
  return addBusinessDays(iso, 0);
}

/** The date from which points earned on `earnedOn` can no longer be used (§11.3). */
export function pointsExpiryDate(earnedOn: string, expiryMonths: number): string {
  if (!Number.isSafeInteger(expiryMonths) || expiryMonths <= 0) {
    throw new RangeError("expiry months must be a positive integer");
  }
  return addMonthsToDate(earnedOn, expiryMonths);
}

export interface PointsLot {
  readonly id: string;
  readonly points: number;
  readonly earnedOn: string;
  /** Points of this lot cannot be used on or after this date. */
  readonly expiresOn: string;
}

/**
 * The nightly expiry (§11.3), first in first out: points used so far (redemptions, earlier
 * expiries, negative adjustments and reversals, as a positive total) consume the oldest lots
 * first; whatever is left of a lot whose expiry date has come expires now.
 */
export function expiringPoints(input: {
  readonly lots: readonly PointsLot[];
  readonly usedPoints: number;
  readonly today: string;
}): { readonly points: number; readonly lots: readonly { lotId: string; points: number }[] } {
  assertCount(input.usedPoints, "usedPoints");
  const ordered = [...input.lots].sort((a, b) =>
    a.earnedOn !== b.earnedOn
      ? a.earnedOn < b.earnedOn
        ? -1
        : 1
      : a.id < b.id
        ? -1
        : a.id > b.id
          ? 1
          : 0,
  );
  let used = input.usedPoints;
  const expiring: { lotId: string; points: number }[] = [];
  for (const lot of ordered) {
    assertCount(lot.points, "lot points");
    const consumed = Math.min(lot.points, used);
    used -= consumed;
    const left = lot.points - consumed;
    if (left > 0 && lot.expiresOn <= input.today) expiring.push({ lotId: lot.id, points: left });
  }
  return { points: expiring.reduce((sum, lot) => sum + lot.points, 0), lots: expiring };
}
