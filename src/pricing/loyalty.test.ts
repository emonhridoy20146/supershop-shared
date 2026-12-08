import { describe, expect, it } from "vitest";
import {
  wholePointsFor,
  addMonthsToDate,
  expiringPoints,
  maxRedeemablePoints,
  pointsEarned,
  pointsExpiryDate,
  pointsToRestore,
  pointsToReverse,
  pointsValuePaisa,
  pointsWorthPaisa,
  redemptionProblems,
} from "./loyalty";
import type { LoyaltyRule } from "./types";

// 1 point per ৳100, a point is worth ৳1, redeem in tens.
const RULE: LoyaltyRule = {
  earnUnitPaisa: 10_000,
  pointsPerUnit: 1,
  redeemValuePaisa: 100,
  minRedeemPoints: 10,
};

describe("earning (docs/07 §11.1)", () => {
  it("floors the eligible amount to whole earn units", () => {
    expect(pointsEarned(0, RULE)).toBe(0);
    expect(pointsEarned(-5000, RULE)).toBe(0);
    expect(pointsEarned(9999, RULE)).toBe(0);
    expect(pointsEarned(10_000, RULE)).toBe(1);
    expect(pointsEarned(129_950, RULE)).toBe(12);
    expect(pointsEarned(129_950, { ...RULE, pointsPerUnit: 3 })).toBe(36);
  });

  it("applies a tier multiplier and rounds down (MKT-01)", () => {
    expect(pointsEarned(50_000, RULE, 15_000)).toBe(7); // 5 × 1.5 = 7.5
    expect(pointsEarned(50_000, RULE, 20_000)).toBe(10);
  });

  it("refuses a malformed rule", () => {
    expect(() => pointsEarned(100, { ...RULE, earnUnitPaisa: 0 })).toThrow(RangeError);
    expect(() => pointsEarned(1.5, RULE)).toThrow(RangeError);
  });
});

describe("redeeming (docs/07 §11.2)", () => {
  it("values points and finds the most that can be redeemed", () => {
    expect(pointsValuePaisa(30, RULE)).toBe(3000);
    expect(maxRedeemablePoints({ balance: 57, totalPaisa: 100_000, rule: RULE })).toBe(50);
    expect(maxRedeemablePoints({ balance: 500, totalPaisa: 4550, rule: RULE })).toBe(40);
    expect(maxRedeemablePoints({ balance: 9, totalPaisa: 100_000, rule: RULE })).toBe(0);
  });

  it("names every problem with a redemption", () => {
    expect(redemptionProblems({ points: 30, balance: 50, totalPaisa: 10_000, rule: RULE })).toEqual(
      [],
    );
    expect(redemptionProblems({ points: 35, balance: 30, totalPaisa: 3000, rule: RULE })).toEqual([
      "POINTS_MIN_REDEEM",
      "POINTS_INSUFFICIENT",
      "POINTS_EXCEED_TOTAL",
    ]);
  });
});

describe("returns (docs/07 §9.5)", () => {
  it("takes back what the returned part earned, never more than the sale earned", () => {
    // Sale: ৳1,299.50 eligible → 12 points.
    const sale = { earnedPoints: 12, eligiblePaisa: 129_950, rule: RULE };
    expect(
      pointsToReverse({ ...sale, returnedEligiblePaisa: 30_000, alreadyReversedPoints: 0 }),
    ).toBe(3);
    // A second return of ৳300: kept ৳699.50 earns 6, so 3 more come back.
    expect(
      pointsToReverse({ ...sale, returnedEligiblePaisa: 60_000, alreadyReversedPoints: 3 }),
    ).toBe(3);
    expect(
      pointsToReverse({ ...sale, returnedEligiblePaisa: 129_950, alreadyReversedPoints: 6 }),
    ).toBe(6);
    expect(
      pointsToReverse({ ...sale, returnedEligiblePaisa: 200_000, alreadyReversedPoints: 12 }),
    ).toBe(0);
  });

  it("gives redeemed points back in proportion, all of them on a full return", () => {
    const sale = { redeemedPoints: 50, saleNetPaisa: 30_000 };
    expect(pointsToRestore({ ...sale, refundedPaisa: 10_000, alreadyRestoredPoints: 0 })).toBe(16);
    expect(pointsToRestore({ ...sale, refundedPaisa: 20_000, alreadyRestoredPoints: 16 })).toBe(17);
    expect(pointsToRestore({ ...sale, refundedPaisa: 30_000, alreadyRestoredPoints: 33 })).toBe(17);
    expect(pointsToRestore({ ...sale, refundedPaisa: 30_000, alreadyRestoredPoints: 50 })).toBe(0);
    expect(
      pointsToRestore({
        redeemedPoints: 0,
        saleNetPaisa: 30_000,
        refundedPaisa: 30_000,
        alreadyRestoredPoints: 0,
      }),
    ).toBe(0);
  });
});

describe("expiry (docs/07 §11.3)", () => {
  it("adds months, keeping the day or the last day of a short month", () => {
    expect(addMonthsToDate("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonthsToDate("2028-01-31", 1)).toBe("2028-02-29");
    expect(addMonthsToDate("2026-11-15", 12)).toBe("2027-11-15");
    expect(addMonthsToDate("2026-03-31", -1)).toBe("2026-02-28");
    expect(pointsExpiryDate("2026-12-01", 12)).toBe("2027-12-01");
    expect(() => pointsExpiryDate("2026-12-01", 0)).toThrow(RangeError);
  });

  it("expires what is left of due lots after use is taken from the oldest first", () => {
    const lots = [
      { id: "l2", points: 40, earnedOn: "2026-02-01", expiresOn: "2027-02-01" },
      { id: "l1", points: 100, earnedOn: "2026-01-01", expiresOn: "2027-01-01" },
      { id: "l3", points: 25, earnedOn: "2026-03-01", expiresOn: "2027-03-01" },
    ];
    expect(expiringPoints({ lots, usedPoints: 70, today: "2026-12-31" })).toEqual({
      points: 0,
      lots: [],
    });
    expect(expiringPoints({ lots, usedPoints: 70, today: "2027-01-01" })).toEqual({
      points: 30,
      lots: [{ lotId: "l1", points: 30 }],
    });
    // The next night: the 30 expired yesterday now count as used.
    expect(expiringPoints({ lots, usedPoints: 100, today: "2027-02-01" })).toEqual({
      points: 40,
      lots: [{ lotId: "l2", points: 40 }],
    });
    expect(expiringPoints({ lots, usedPoints: 200, today: "2028-01-01" }).points).toBe(0);
  });
});

describe("pointsWorthPaisa", () => {
  it("values points from one point's worth", () => {
    expect(pointsWorthPaisa(30, 100)).toBe(3000);
    expect(pointsWorthPaisa(0, 100)).toBe(0);
    expect(() => pointsWorthPaisa(-1, 100)).toThrow(RangeError);
    expect(() => pointsWorthPaisa(1.5, 100)).toThrow(RangeError);
    expect(() => pointsWorthPaisa(Number.MAX_SAFE_INTEGER, 2)).toThrow(RangeError);
  });
});

describe("wholePointsFor (POS-27, D-195)", () => {
  it("gives whole points worth exactly the amount, else null", () => {
    expect(wholePointsFor(300, 100)).toBe(3);
    expect(wholePointsFor(0, 100)).toBe(0);
    expect(wholePointsFor(250, 100)).toBeNull();
    expect(wholePointsFor(300, 0)).toBeNull();
    expect(() => wholePointsFor(-100, 100)).toThrow(RangeError);
  });
});
