/**
 * CRD-21 (D-198): credit-limit review suggestions from payment history and purchase pattern.
 *
 * Over the review window (`credit.limitReviewMonths`, default 6) each account's facts are
 * gathered: credit bought each month, the peak balance, how many days bills took to pay (weighted
 * by amount) and how late the latest payer was. `suggestCreditLimit` turns them into one
 * suggestion: raise, lower or keep, with the reasons. A person decides: applying it is the
 * ordinary limit change, with its approvals and history.
 */
import { z } from "zod";
import { paisa, percentOf } from "../money";
import { idSchema, listQuerySchema } from "./common";

/** Suggested limits are whole ৳500 steps. */
export const CREDIT_LIMIT_STEP_PAISA = 50_000;
/** Fewer months of credit buying than this: too little history to judge. */
const MIN_ACTIVE_MONTHS = 3;
const BASIS_POINTS = 10_000n;
/** Months of steady use before an unused limit is lowered. */
const UNUSED_MONTHS = 6;
const OVERDUE_DAYS_LOWER = 30;
const LATE_DAYS_LOWER = 60;
/** Peak balance at or above 80% of the limit: the limit is tight. */
const TIGHT_BP = 8000;
/** Peak balance under 30% of the limit: the limit is mostly unused. */
const UNUSED_BP = 3000;
/** A raise covers the busiest month and a quarter, never more than half again the limit. */
const RAISE_OF_BUSIEST_BP = 12_500;
const RAISE_CAP_BP = 15_000;
/** An unused limit comes down to the peak and a half. */
const UNUSED_HEADROOM_BP = 15_000;

export const CREDIT_LIMIT_ACTIONS = ["raise", "lower", "keep"] as const;
export type CreditLimitAction = (typeof CREDIT_LIMIT_ACTIONS)[number];

export const CREDIT_LIMIT_REASONS = [
  "too_little_history",
  "overdue_now",
  "paid_very_late",
  "pays_after_terms",
  "limit_tight_pays_on_time",
  "limit_unused",
  "in_line",
] as const;
export type CreditLimitReason = (typeof CREDIT_LIMIT_REASONS)[number];
export const CREDIT_LIMIT_REASON_LABELS: Readonly<Record<CreditLimitReason, string>> = {
  too_little_history: "Too little credit history to judge",
  overdue_now: "Has bills more than 30 days overdue now",
  paid_very_late: "Paid a bill more than 60 days late in the period",
  pays_after_terms: "Takes longer to pay than the terms and grace allow",
  limit_tight_pays_on_time: "Uses most of the limit and pays on time",
  limit_unused: "Uses well under a third of the limit",
  in_line: "Limit matches how the account is used",
};

export interface CreditReviewFacts {
  readonly limitPaisa: number;
  readonly termsDays: number;
  readonly graceDays: number;
  readonly balancePaisa: number;
  /** Days the oldest overdue bill is past due today (0 when none). */
  readonly overdueDays: number;
  /** Highest balance the account reached in the window. */
  readonly peakBalancePaisa: number;
  /** Credit bought in the busiest month of the window. */
  readonly busiestMonthPaisa: number;
  /** Months of the window with credit bought. */
  readonly activeMonths: number;
  /** Days from bill to payment, weighted by amount; null when nothing was paid. */
  readonly avgDaysToPay: number | null;
  /** Most days a payment came after the bill's due date (0 when always on time). */
  readonly maxDaysLate: number;
}

export interface CreditLimitSuggestion {
  readonly action: CreditLimitAction;
  readonly suggestedLimitPaisa: number;
  readonly reasons: readonly CreditLimitReason[];
}

/** Up to the next whole step (a step at least), in integer arithmetic. */
function stepUp(amount: number): number {
  const step = BigInt(CREDIT_LIMIT_STEP_PAISA);
  const steps = (BigInt(Math.max(amount, 1)) + step - 1n) / step;
  return Number(steps * step);
}

/** Whether `part` is at least `bp` basis points of `whole` (exact, no division). */
function atLeastShare(part: number, whole: number, bp: number): boolean {
  return BigInt(part) * BASIS_POINTS >= BigInt(whole) * BigInt(bp);
}

function keep(facts: CreditReviewFacts, reason: CreditLimitReason): CreditLimitSuggestion {
  return { action: "keep", suggestedLimitPaisa: facts.limitPaisa, reasons: [reason] };
}

function lower(
  facts: CreditReviewFacts,
  targetPaisa: number,
  reasons: readonly CreditLimitReason[],
): CreditLimitSuggestion {
  const suggested = Math.min(facts.limitPaisa, stepUp(targetPaisa));
  return suggested < facts.limitPaisa
    ? { action: "lower", suggestedLimitPaisa: suggested, reasons }
    : keep(facts, "in_line");
}

/** The review rule (D-198); the first that applies wins. */
export function suggestCreditLimit(facts: CreditReviewFacts): CreditLimitSuggestion {
  const limit = paisa(facts.limitPaisa);
  const risk: CreditLimitReason[] = [
    ...(facts.overdueDays > OVERDUE_DAYS_LOWER ? (["overdue_now"] as const) : []),
    ...(facts.maxDaysLate > LATE_DAYS_LOWER ? (["paid_very_late"] as const) : []),
  ];
  if (risk.length > 0) return lower(facts, facts.balancePaisa, risk);
  if (facts.activeMonths < MIN_ACTIVE_MONTHS) return keep(facts, "too_little_history");
  const slow =
    facts.avgDaysToPay !== null && facts.avgDaysToPay > facts.termsDays + facts.graceDays;
  if (slow) {
    return lower(facts, Math.max(facts.balancePaisa, facts.busiestMonthPaisa), [
      "pays_after_terms",
    ]);
  }
  const tight = atLeastShare(facts.peakBalancePaisa, facts.limitPaisa, TIGHT_BP);
  const unused = !atLeastShare(facts.peakBalancePaisa, facts.limitPaisa, UNUSED_BP);
  const onTime =
    facts.maxDaysLate <= facts.graceDays &&
    (facts.avgDaysToPay === null || facts.avgDaysToPay <= facts.termsDays);
  if (tight && onTime) {
    const wanted = stepUp(percentOf(paisa(facts.busiestMonthPaisa), RAISE_OF_BUSIEST_BP));
    const cap = Math.max(stepUp(percentOf(limit, RAISE_CAP_BP)), facts.limitPaisa);
    const suggested = Math.min(Math.max(wanted, facts.limitPaisa + CREDIT_LIMIT_STEP_PAISA), cap);
    return suggested > facts.limitPaisa
      ? { action: "raise", suggestedLimitPaisa: suggested, reasons: ["limit_tight_pays_on_time"] }
      : keep(facts, "in_line");
  }
  if (unused && facts.activeMonths >= UNUSED_MONTHS) {
    return lower(facts, percentOf(paisa(facts.peakBalancePaisa), UNUSED_HEADROOM_BP), [
      "limit_unused",
    ]);
  }
  return keep(facts, "in_line");
}

export const creditLimitReviewQuerySchema = listQuerySchema({
  sort: ["customerName", "limitPaisa"],
  defaultSort: "customerName",
  filters: {
    branchId: idSchema.optional(),
    /** Leave out to see every account that should change (raise and lower). */
    action: z.enum(CREDIT_LIMIT_ACTIONS).optional(),
  },
});

export interface CreditLimitReviewDto extends CreditLimitSuggestion {
  readonly customer: { readonly id: string; readonly code: string; readonly name: string };
  readonly limitPaisa: number;
  readonly from: string;
  readonly to: string;
  readonly facts: CreditReviewFacts;
}
