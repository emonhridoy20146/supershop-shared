import { describe, expect, it } from "vitest";
import { suggestCreditLimit, type CreditReviewFacts } from "./credit-review";

const base: CreditReviewFacts = {
  limitPaisa: 1_000_000,
  termsDays: 30,
  graceDays: 5,
  balancePaisa: 400_000,
  overdueDays: 0,
  peakBalancePaisa: 600_000,
  busiestMonthPaisa: 500_000,
  activeMonths: 6,
  avgDaysToPay: 20,
  maxDaysLate: 0,
};

describe("suggestCreditLimit (CRD-21)", () => {
  it("keeps a limit that matches use", () => {
    expect(suggestCreditLimit(base)).toEqual({
      action: "keep",
      suggestedLimitPaisa: 1_000_000,
      reasons: ["in_line"],
    });
  });

  it("raises a tight limit for an on-time payer, capped at half again", () => {
    const tight = suggestCreditLimit({
      ...base,
      peakBalancePaisa: 900_000,
      busiestMonthPaisa: 900_000,
    });
    // 125% of ৳9,000 = ৳11,250 → ৳11,500.
    expect(tight).toMatchObject({ action: "raise", suggestedLimitPaisa: 1_150_000 });
    const capped = suggestCreditLimit({
      ...base,
      peakBalancePaisa: 950_000,
      busiestMonthPaisa: 3_000_000,
    });
    expect(capped.suggestedLimitPaisa).toBe(1_500_000);
    // At least one step up.
    const small = suggestCreditLimit({
      ...base,
      peakBalancePaisa: 800_000,
      busiestMonthPaisa: 100_000,
    });
    expect(small.suggestedLimitPaisa).toBe(1_050_000);
  });

  it("lowers for overdue bills, very late or slow payment", () => {
    expect(suggestCreditLimit({ ...base, overdueDays: 31 })).toEqual({
      action: "lower",
      suggestedLimitPaisa: 400_000,
      reasons: ["overdue_now"],
    });
    expect(suggestCreditLimit({ ...base, maxDaysLate: 61, overdueDays: 40 }).reasons).toEqual([
      "overdue_now",
      "paid_very_late",
    ]);
    expect(suggestCreditLimit({ ...base, avgDaysToPay: 40 })).toMatchObject({
      action: "lower",
      suggestedLimitPaisa: 500_000,
      reasons: ["pays_after_terms"],
    });
  });

  it("lowers an unused limit to the peak and a half; waits for history", () => {
    expect(suggestCreditLimit({ ...base, peakBalancePaisa: 200_000 })).toMatchObject({
      action: "lower",
      suggestedLimitPaisa: 300_000,
    });
    expect(suggestCreditLimit({ ...base, peakBalancePaisa: 200_000, activeMonths: 4 }).action).toBe(
      "keep",
    );
    expect(suggestCreditLimit({ ...base, activeMonths: 2 }).reasons).toEqual([
      "too_little_history",
    ]);
    // Risk is judged even without history.
    expect(suggestCreditLimit({ ...base, activeMonths: 1, overdueDays: 45 }).action).toBe("lower");
  });
});
