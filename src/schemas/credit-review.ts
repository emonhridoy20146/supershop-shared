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

import { idSchema, listQuerySchema } from "./common";
import { CREDIT_LIMIT_ACTIONS, type CREDIT_LIMIT_REASONS } from "../constants/credit-review";
export {
  CREDIT_LIMIT_ACTIONS,
  CREDIT_LIMIT_REASONS,
  CREDIT_LIMIT_REASON_LABELS,
  CREDIT_LIMIT_STEP_PAISA,
  suggestCreditLimit,
} from "../constants/credit-review";
export type CreditLimitAction = (typeof CREDIT_LIMIT_ACTIONS)[number];
export type CreditLimitReason = (typeof CREDIT_LIMIT_REASONS)[number];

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
