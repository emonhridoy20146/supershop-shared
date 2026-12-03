import { describe, expect, it } from "vitest";
import {
  leasePresentValue,
  leasePresentValueOf,
  leaseRents,
  leaseSchedule,
  leaseScheduleOf,
} from "./leases";

describe("lease accounting (FIN-13)", () => {
  it("discounts the rent exactly", () => {
    expect(leasePresentValue({ monthlyRentPaisa: 1_000_000, months: 12, rateBp: 0 })).toBe(
      12_000_000,
    );
    // ৳10,000 a month for 12 months at 12 % a year (1 % a month): 112,550.77.
    expect(leasePresentValue({ monthlyRentPaisa: 1_000_000, months: 12, rateBp: 1_200 })).toBe(
      11_255_077,
    );
  });

  it("schedules interest, principal and depreciation down to exactly zero", () => {
    const { presentValuePaisa, rows } = leaseSchedule({
      monthlyRentPaisa: 1_000_000,
      months: 12,
      rateBp: 1_200,
    });
    expect(rows[0]).toMatchObject({
      openingPaisa: 11_255_077,
      interestPaisa: 112_551,
      principalPaisa: 887_449,
      depreciationPaisa: 937_923,
    });
    expect(rows.at(-1)?.closingPaisa).toBe(0);
    const sum = (key: "interestPaisa" | "principalPaisa" | "depreciationPaisa") =>
      rows.reduce((total, row) => total + row[key], 0);
    expect(sum("principalPaisa")).toBe(presentValuePaisa);
    expect(sum("depreciationPaisa")).toBe(presentValuePaisa);
    expect(sum("interestPaisa") + sum("principalPaisa")).toBe(12_000_000);
  });
});

describe("lease rent terms (D-159, Q-FIN13)", () => {
  it("escalates the rent every so many months, compounding", () => {
    expect(
      leaseRents({
        monthlyRentPaisa: 100_000,
        months: 26,
        escalation: { everyMonths: 12, percentBp: 1000 },
      }).filter((_, index) => index % 12 === 0),
    ).toEqual([100_000, 110_000, 121_000]);
    expect(leaseRents({ monthlyRentPaisa: 333, months: 3 })).toEqual([333, 333, 333]);
  });

  it("discounts rent in advance one month less than in arrears", () => {
    const rents = [100_000, 100_000, 100_000];
    const arrears = leasePresentValueOf({ rents, rateBp: 1200 });
    const advance = leasePresentValueOf({ rents, rateBp: 1200, timing: "advance" });
    // 1 % a month: advance = arrears × 1.01.
    expect(arrears).toBe(294_099);
    expect(advance).toBe(297_040);
    expect(leasePresentValueOf({ rents, rateBp: 0, timing: "advance" })).toBe(300_000);
    expect(arrears).toBe(leasePresentValue({ monthlyRentPaisa: 100_000, months: 3, rateBp: 1200 }));
  });

  it("schedules any rents so the liability and the asset end at zero", () => {
    const rents = leaseRents({
      monthlyRentPaisa: 50_000,
      months: 36,
      escalation: { everyMonths: 12, percentBp: 500 },
    });
    for (const timing of ["arrears", "advance"] as const) {
      const pv = leasePresentValueOf({ rents, rateBp: 900, timing });
      const rows = leaseScheduleOf({
        rents,
        rateBp: 900,
        timing,
        liabilityPaisa: pv,
        rightOfUsePaisa: pv,
      });
      expect(rows).toHaveLength(36);
      expect(rows.at(-1)?.closingPaisa).toBe(0);
      expect(rows.reduce((sum, row) => sum + row.principalPaisa, 0)).toBe(pv);
      expect(rows.reduce((sum, row) => sum + row.depreciationPaisa, 0)).toBe(pv);
      expect(rows.reduce((sum, row) => sum + row.rentPaisa, 0)).toBe(
        rents.reduce((sum, rent) => sum + rent, 0),
      );
      // Interest stays small and positive: the rounding is absorbed in the last month.
      expect(rows.every((row) => row.interestPaisa >= 0)).toBe(true);
    }
  });
});
