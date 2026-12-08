import { describe, expect, it } from "vitest";
import {
  planRefund,
  proRata,
  refundForReturn,
  returnableMilli,
  rewardDeduction,
  returnWindowStatus,
  voidRule,
} from "./returns";

describe("refund per returned quantity (docs/07 §9.2)", () => {
  // 3 units with a net of ৳100.00 after discounts (not divisible by 3).
  const line = { qtyMilli: 3000, netPaisa: 10_000, vatPaisa: 1304, pointsEligiblePaisa: 9000 };

  it("adds up exactly to the line's net however the units come back", () => {
    const first = refundForReturn({ line, returnedBeforeMilli: 0, returnQtyMilli: 1000 });
    const second = refundForReturn({ line, returnedBeforeMilli: 1000, returnQtyMilli: 1000 });
    const third = refundForReturn({ line, returnedBeforeMilli: 2000, returnQtyMilli: 1000 });
    expect([first.amountPaisa, second.amountPaisa, third.amountPaisa]).toEqual([3333, 3334, 3333]);
    expect(first.amountPaisa + second.amountPaisa + third.amountPaisa).toBe(10_000);
    expect(first.vatPaisa + second.vatPaisa + third.vatPaisa).toBe(1304);
    expect(first.pointsEligiblePaisa).toBe(3000);
    const all = refundForReturn({ line, returnedBeforeMilli: 0, returnQtyMilli: 3000 });
    expect(all).toEqual({ amountPaisa: 10_000, vatPaisa: 1304, pointsEligiblePaisa: 9000 });
  });

  it("refuses to return more than was sold", () => {
    expect(returnableMilli(line, 2000)).toBe(1000);
    expect(returnableMilli(line, 3000)).toBe(0);
    expect(() =>
      refundForReturn({ line, returnedBeforeMilli: 2500, returnQtyMilli: 1000 }),
    ).toThrow(RangeError);
    expect(() => refundForReturn({ line, returnedBeforeMilli: 0, returnQtyMilli: 0 })).toThrow(
      RangeError,
    );
  });

  it("rounds a pro-rata share half-up", () => {
    expect(proRata(10_000, 1, 3)).toBe(3333);
    expect(proRata(10_000, 2, 3)).toBe(6667);
    expect(proRata(-10_000, 2, 3)).toBe(-6667);
    expect(() => proRata(1, 1, 0)).toThrow(RangeError);
  });
});

describe("where a refund goes (docs/07 §8.6, §9.4, §9.5)", () => {
  it("returns cash as cash, rounded to the cash step", () => {
    const plan = planRefund({
      refundPaisa: 9960,
      sale: {
        netPaisa: 9960,
        payments: [{ method: "cash", amountPaisa: 10_000 }],
        changePaisa: 0,
        pointsRedeemed: 0,
        pointsRedeemedValuePaisa: 0,
      },
      creditBalancePaisa: null,
      cashRoundingStepPaisa: 100,
    });
    expect(plan).toMatchObject({ cashPaisa: 10_000, cashRoundingPaisa: 40, storeCreditPaisa: 0 });
  });

  it("credits the whole refund to the wallet when asked (ONL-24, D-207)", () => {
    const plan = planRefund({
      refundPaisa: 60_000,
      sale: {
        netPaisa: 60_000,
        payments: [
          { method: "cash" as const, amountPaisa: 20_000 },
          { method: "online" as const, amountPaisa: 40_000 },
        ],
        changePaisa: 0,
        pointsRedeemed: 0,
        pointsRedeemedValuePaisa: 0,
      },
      creditBalancePaisa: null,
      cashRoundingStepPaisa: 100,
      allToStoreCredit: true,
    });
    expect(plan).toMatchObject({
      cashPaisa: 0,
      originalMethodPaisa: 0,
      storeCreditPaisa: 60_000,
      cashRoundingPaisa: 0,
    });
  });

  it("sends MFS and card money back by the original method when asked (D-159)", () => {
    const plan = planRefund({
      refundPaisa: 60_000,
      sale: {
        netPaisa: 60_000,
        payments: [
          { method: "cash" as const, amountPaisa: 20_000 },
          { method: "bkash" as const, amountPaisa: 30_000 },
          { method: "card" as const, amountPaisa: 10_000 },
        ],
        changePaisa: 0,
        pointsRedeemed: 0,
        pointsRedeemedValuePaisa: 0,
      },
      creditBalancePaisa: null,
      nonCashRefundTo: "original_method",
    });
    expect(plan.refunds).toEqual([
      { againstMethod: "bkash", to: "original_method", amountPaisa: 30_000 },
      { againstMethod: "card", to: "original_method", amountPaisa: 10_000 },
      { againstMethod: "cash", to: "cash", amountPaisa: 20_000 },
    ]);
    expect(plan).toMatchObject({
      cashPaisa: 20_000,
      storeCreditPaisa: 0,
      originalMethodPaisa: 40_000,
    });
  });

  it("always sends an online prepayment back through its gateway (D-170)", () => {
    const plan = planRefund({
      refundPaisa: 50_000,
      sale: {
        netPaisa: 100_000,
        payments: [
          { method: "online" as const, amountPaisa: 80_000 },
          { method: "cod" as const, amountPaisa: 20_000 },
        ],
        changePaisa: 0,
        pointsRedeemed: 0,
        pointsRedeemedValuePaisa: 0,
      },
      creditBalancePaisa: null,
      codDuePaisa: 20_000,
      nonCashRefundTo: "cash",
    });
    expect(plan.refunds).toEqual([
      { againstMethod: "cod", to: "cod", amountPaisa: 10_000 },
      { againstMethod: "online", to: "original_method", amountPaisa: 40_000 },
    ]);
    expect(plan).toMatchObject({
      cashPaisa: 0,
      originalMethodPaisa: 40_000,
      codReductionPaisa: 10_000,
    });
  });

  it("gives redeemed points back in proportion and the rest by the original methods", () => {
    const sale = {
      netPaisa: 100_000,
      payments: [
        { method: "points" as const, amountPaisa: 10_000 },
        { method: "cash" as const, amountPaisa: 50_000 },
        { method: "bkash" as const, amountPaisa: 40_000 },
      ],
      changePaisa: 0,
      pointsRedeemed: 100,
      pointsRedeemedValuePaisa: 10_000,
    };
    const plan = planRefund({
      refundPaisa: 50_000,
      sale,
      creditBalancePaisa: null,
      nonCashRefundTo: "store_credit",
    });
    expect(plan.pointsRestored).toBe(50);
    expect(plan.pointsRestoredValuePaisa).toBe(5000);
    expect(plan.refunds).toEqual([
      { againstMethod: "bkash", to: "store_credit", amountPaisa: 20_000 },
      { againstMethod: "cash", to: "cash", amountPaisa: 25_000 },
    ]);
    // The rest of the sale comes back without exceeding any method.
    const rest = planRefund({
      refundPaisa: 50_000,
      sale,
      previous: {
        refundedPaisa: 50_000,
        pointsRestored: 50,
        byMethod: { bkash: 20_000, cash: 25_000 },
      },
      creditBalancePaisa: null,
    });
    expect(rest.pointsRestored).toBe(50);
    expect(rest.refunds).toEqual([
      { againstMethod: "bkash", to: "cash", amountPaisa: 20_000 },
      { againstMethod: "cash", to: "cash", amountPaisa: 25_000 },
    ]);
  });

  it("reduces the credit balance first on a credit sale, refunding only the excess", () => {
    const sale = {
      netPaisa: 30_000,
      payments: [
        { method: "credit" as const, amountPaisa: 20_000 },
        { method: "cash" as const, amountPaisa: 10_000 },
      ],
      changePaisa: 0,
      pointsRedeemed: 0,
      pointsRedeemedValuePaisa: 0,
    };
    const owes = planRefund({ refundPaisa: 15_000, sale, creditBalancePaisa: 50_000 });
    expect(owes).toMatchObject({ creditReductionPaisa: 15_000, cashPaisa: 0, refunds: [] });
    const paidOff = planRefund({ refundPaisa: 15_000, sale, creditBalancePaisa: 4000 });
    expect(paidOff.creditReductionPaisa).toBe(4000);
    expect(paidOff.cashPaisa).toBe(11_000);
  });

  it("counts change against the cash paid and refuses refunds above the sale", () => {
    const sale = {
      netPaisa: 8000,
      payments: [{ method: "cash" as const, amountPaisa: 10_000 }],
      changePaisa: 2000,
      pointsRedeemed: 0,
      pointsRedeemedValuePaisa: 0,
    };
    expect(planRefund({ refundPaisa: 8000, sale, creditBalancePaisa: null }).cashPaisa).toBe(8000);
    expect(() => planRefund({ refundPaisa: 8001, sale, creditBalancePaisa: null })).toThrow(
      RangeError,
    );
  });
});

describe("return window and voids (docs/07 §9.3, §9.6)", () => {
  it("needs approval beyond the window or for a return dated before the sale", () => {
    const sale = { saleBusinessDate: "2026-12-01", windowDays: 7 };
    expect(returnWindowStatus({ ...sale, today: "2026-12-08" })).toEqual({
      daysSinceSale: 7,
      needsApproval: false,
    });
    expect(returnWindowStatus({ ...sale, today: "2026-12-09" })).toEqual({
      daysSinceSale: 8,
      needsApproval: true,
    });
    expect(returnWindowStatus({ ...sale, today: "2026-11-30" }).needsApproval).toBe(true);
    expect(returnWindowStatus({ ...sale, windowDays: 0, today: "2026-12-01" }).needsApproval).toBe(
      false,
    );
    expect(() => returnWindowStatus({ ...sale, windowDays: -1, today: "2026-12-01" })).toThrow(
      RangeError,
    );
  });

  it("lets a paid sale be voided only on its business date", () => {
    expect(voidRule({ paid: false, saleBusinessDate: "2026-12-01", today: "2026-12-05" })).toBe(
      "cashier_with_reason",
    );
    expect(voidRule({ paid: true, saleBusinessDate: "2026-12-01", today: "2026-12-01" })).toBe(
      "manager_pin",
    );
    expect(voidRule({ paid: true, saleBusinessDate: "2026-12-01", today: "2026-12-02" })).toBe(
      "use_return",
    );
  });
});

describe("online orders returned before or after the cash is collected (D-122)", () => {
  const sale = {
    netPaisa: 51_000,
    payments: [{ method: "cod" as const, amountPaisa: 51_000 }],
    changePaisa: 0,
    pointsRedeemed: 0,
    pointsRedeemedValuePaisa: 0,
  };

  it("asks the rider for less while the cash on delivery is still due", () => {
    const plan = planRefund({
      refundPaisa: 51_000,
      sale,
      creditBalancePaisa: null,
      codDuePaisa: 51_000,
    });
    expect(plan).toMatchObject({ codReductionPaisa: 51_000, cashPaisa: 0, storeCreditPaisa: 0 });
    expect(plan.refunds).toEqual([{ againstMethod: "cod", to: "cod", amountPaisa: 51_000 }]);
  });

  it("gives cash back for what was already collected", () => {
    const collected = planRefund({
      refundPaisa: 20_000,
      sale,
      creditBalancePaisa: null,
      codDuePaisa: 0,
    });
    expect(collected).toMatchObject({ codReductionPaisa: 0, cashPaisa: 20_000 });
    const part = planRefund({
      refundPaisa: 20_000,
      sale,
      creditBalancePaisa: null,
      codDuePaisa: 5_000,
    });
    expect(part).toMatchObject({ codReductionPaisa: 5_000, cashPaisa: 15_000 });
  });
});

describe("buy-X-get-Y returns (D-159, Q-PR7)", () => {
  const deal = {
    buyQtyMilli: 2000,
    getQtyMilli: 1000,
    qualifyingSoldMilli: 2000,
    rewardSoldMilli: 1000,
    rewardDiscountPaisa: 5000,
  };

  it("deducts the kept free item's value when its paid items come back", () => {
    expect(
      rewardDeduction({
        ...deal,
        qualifyingKeptMilli: 1000,
        rewardKeptMilli: 1000,
        alreadyDeductedPaisa: 0,
      }),
    ).toBe(5000);
    // Nothing more when the second paid item comes back too.
    expect(
      rewardDeduction({
        ...deal,
        qualifyingKeptMilli: 0,
        rewardKeptMilli: 1000,
        alreadyDeductedPaisa: 5000,
      }),
    ).toBe(0);
  });

  it("gives the deduction back when the free item is returned as well", () => {
    expect(
      rewardDeduction({
        ...deal,
        qualifyingKeptMilli: 0,
        rewardKeptMilli: 0,
        alreadyDeductedPaisa: 5000,
      }),
    ).toBe(-5000);
    expect(
      rewardDeduction({
        ...deal,
        qualifyingKeptMilli: 1000,
        rewardKeptMilli: 0,
        alreadyDeductedPaisa: 0,
      }),
    ).toBe(0);
  });

  it("keeps rounds still earned by the paid units left", () => {
    // Buy 2 get 1, bought 5 (2 rounds, 2 free): returning 1 paid leaves 4 = 2 rounds.
    const two = {
      ...deal,
      qualifyingSoldMilli: 5000,
      rewardSoldMilli: 2000,
      rewardDiscountPaisa: 8000,
    };
    expect(
      rewardDeduction({
        ...two,
        qualifyingKeptMilli: 4000,
        rewardKeptMilli: 2000,
        alreadyDeductedPaisa: 0,
      }),
    ).toBe(0);
    // Returning 2 more leaves 2 = 1 round: one free unit is no longer earned (half the discount).
    expect(
      rewardDeduction({
        ...two,
        qualifyingKeptMilli: 2000,
        rewardKeptMilli: 2000,
        alreadyDeductedPaisa: 0,
      }),
    ).toBe(4000);
  });
});

describe("gift card refunds (D-169)", () => {
  it("puts a gift card's share back on the card, never into store credit", () => {
    const plan = planRefund({
      refundPaisa: 30_000,
      sale: {
        netPaisa: 60_000,
        payments: [
          { method: "gift_card" as const, amountPaisa: 40_000 },
          { method: "cash" as const, amountPaisa: 20_000 },
        ],
        changePaisa: 0,
        pointsRedeemed: 0,
        pointsRedeemedValuePaisa: 0,
      },
      creditBalancePaisa: null,
    });
    expect(plan.refunds).toEqual([
      { againstMethod: "cash", to: "cash", amountPaisa: 10_000 },
      { againstMethod: "gift_card", to: "gift_card", amountPaisa: 20_000 },
    ]);
    expect(plan.giftCardPaisa).toBe(20_000);
    expect(plan.storeCreditPaisa).toBe(0);
  });
});
