import { describe, expect, it } from "vitest";
import { deferredRevenueFor, measureLoyaltyDay, type LoyaltyDayInput } from "./loyalty-liability";

/** ৳1 a point, 1 point per ৳100: points are worth 1% of the price. */
const settings = {
  redeemValuePaisa: 100,
  expectedRedemptionBp: 10_000,
  pointsPerUnit: 1,
  earnUnitPaisa: 10_000,
};
const none = {
  earnedWithSales: 0,
  granted: 0,
  changeIn: 0,
  changeOut: 0,
  redeemed: 0,
  restored: 0,
  reversed: 0,
  expired: 0,
  removed: 0,
};
const day = (over: Partial<LoyaltyDayInput>): LoyaltyDayInput => ({
  openingPoints: 0,
  openingLiabilityPaisa: 0,
  firstRun: false,
  movements: none,
  faceValuePaisa: 0,
  settings,
  ...over,
});

describe("IFRS 15 loyalty measurement (FIN-15, D-205)", () => {
  it("defers the points' relative stand-alone selling price", () => {
    // ৳10,000 spent earns 100 points worth ৳100: 100 × 100 ÷ 1.01 = 9,901 paisa.
    expect(deferredRevenueFor(100, settings)).toBe(9_901);
    // Expecting 80% redemption: 100 × 80 ÷ 1.008 = 7,937 paisa.
    expect(deferredRevenueFor(100, { ...settings, expectedRedemptionBp: 8_000 })).toBe(7_937);
  });

  it("releases to revenue on redemption and to breakage on expiry", () => {
    const earned = measureLoyaltyDay(day({ movements: { ...none, earnedWithSales: 1_000 } }));
    expect(earned).toMatchObject({ closingPoints: 1_000, deferredPaisa: 99_010 });
    const used = measureLoyaltyDay(
      day({
        openingPoints: 1_000,
        openingLiabilityPaisa: earned.closingLiabilityPaisa,
        movements: { ...none, redeemed: 400, expired: 100 },
        faceValuePaisa: 40_000,
      }),
    );
    expect(used).toMatchObject({
      closingPoints: 500,
      releasedPaisa: 39_604,
      breakagePaisa: 9_901,
      closingLiabilityPaisa: 49_505,
      reclassifiedPaisa: 40_000,
    });
    // The last points lapse: the whole rest is breakage.
    const gone = measureLoyaltyDay(
      day({
        openingPoints: 500,
        openingLiabilityPaisa: 49_505,
        movements: { ...none, expired: 500 },
      }),
    );
    expect(gone).toMatchObject({
      closingPoints: 0,
      closingLiabilityPaisa: 0,
      breakagePaisa: 49_505,
    });
  });

  it("recognises expected breakage as points are redeemed", () => {
    const rate = { ...settings, expectedRedemptionBp: 5_000 };
    const earned = measureLoyaltyDay(
      day({ movements: { ...none, earnedWithSales: 1_000 }, settings: rate }),
    );
    const used = measureLoyaltyDay(
      day({
        openingPoints: 1_000,
        openingLiabilityPaisa: earned.closingLiabilityPaisa,
        movements: { ...none, redeemed: 250 },
        settings: rate,
      }),
    );
    // A quarter of the points redeemed at half the expected rate releases half the liability.
    expect(used.releasedPaisa).toBe(Math.round(earned.closingLiabilityPaisa / 2));
  });

  it("recognises the outstanding points on the first run and values change and free points", () => {
    const first = measureLoyaltyDay(
      day({
        firstRun: true,
        openingPoints: 300,
        movements: { ...none, granted: 50, changeIn: 7 },
      }),
    );
    expect(first).toMatchObject({
      openingRecognisedPaisa: 30_000,
      grantedPaisa: 5_000,
      changePaisa: 700,
      closingPoints: 357,
      closingLiabilityPaisa: 35_700,
    });
  });

  it("still counts points off when nothing is carried for them", () => {
    const off = measureLoyaltyDay(
      day({ openingPoints: 40, movements: { ...none, removed: 10, earnedWithSales: 0 } }),
    );
    expect(off).toMatchObject({ closingPoints: 30, removedPaisa: 0, closingLiabilityPaisa: 0 });
  });
});
