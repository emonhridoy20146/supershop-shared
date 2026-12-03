import { describe, expect, it } from "vitest";
import { paisa } from "../money";
import {
  addWorkingDays,
  completedServiceMonths,
  completedServiceYears,
  createPayrollRunBodySchema,
  createSettlementBodySchema,
  daysInclusive,
  isFriday,
  overtimePay,
  payTotals,
  periodBounds,
  periodOf,
  proratePaisa,
  serviceBenefit,
} from "./payroll";

const DAYS = {
  resignationShort: 14,
  resignationLong: 30,
  termination: 30,
  retirement: 30,
  death: 30,
  dismissal: 15,
};

describe("payroll calculations (HRM-06, HRM-07, HRM-10, HRM-16)", () => {
  it("knows a month's bounds, including leap years", () => {
    expect(periodBounds("2026-02")).toEqual({ from: "2026-02-01", to: "2026-02-28", days: 28 });
    expect(periodBounds("2028-02").days).toBe(29);
    expect(periodBounds("2026-12")).toEqual({ from: "2026-12-01", to: "2026-12-31", days: 31 });
    expect(periodOf("2026-11-30")).toBe("2026-11");
    expect(daysInclusive("2026-11-01", "2026-11-30")).toBe(30);
  });

  it("counts working days past Fridays and holidays", () => {
    expect(isFriday("2026-12-04")).toBe(true);
    // Thursday 31 Dec 2026 + 7 working days: skips Fri 1 Jan (also a holiday here) and Fri 8 Jan.
    expect(addWorkingDays("2026-12-31", 7, new Set())).toBe("2027-01-09");
    expect(addWorkingDays("2026-12-31", 7, new Set(["2027-01-02"]))).toBe("2027-01-10");
    expect(addWorkingDays("2026-12-31", 0, new Set())).toBe("2026-12-31");
  });

  it("prorates with half-up rounding and refuses bad divisors", () => {
    expect(proratePaisa(paisa(1_500_000), 10, 30)).toBe(500_000);
    expect(proratePaisa(paisa(100), 1, 3)).toBe(33);
    expect(proratePaisa(paisa(200), 1, 3)).toBe(67);
    expect(() => proratePaisa(paisa(100), 1, 0)).toThrow(RangeError);
    expect(() => proratePaisa(paisa(100), 0.5, 3)).toThrow(RangeError);
  });

  it("pays overtime at double the hourly basic over 208 hours a month", () => {
    // ৳15,000 basic: ৳72.12 an hour; 3 h at double = ৳432.69.
    expect(
      overtimePay({
        basicPaisa: paisa(1_500_000),
        overtimeMinutes: 180,
        rateBp: 20_000,
        weeklyHours: 48,
      }),
    ).toBe(43_269);
    expect(
      overtimePay({
        basicPaisa: paisa(1_500_000),
        overtimeMinutes: 0,
        rateBp: 20_000,
        weeklyHours: 48,
      }),
    ).toBe(0);
    // A 1.5× rate.
    expect(
      overtimePay({
        basicPaisa: paisa(2_080_000),
        overtimeMinutes: 60,
        rateBp: 15_000,
        weeklyHours: 48,
      }),
    ).toBe(15_000);
  });

  it("counts completed years and months of service", () => {
    expect(completedServiceYears("2016-03-15", "2026-03-14")).toBe(9);
    expect(completedServiceYears("2016-03-15", "2026-03-15")).toBe(10);
    expect(completedServiceYears("2026-03-15", "2026-01-01")).toBe(0);
    expect(completedServiceMonths("2025-12-10", "2026-12-09")).toBe(11);
    expect(completedServiceMonths("2025-12-10", "2026-12-10")).toBe(12);
  });

  it("works out the service benefit by the kind of separation", () => {
    const basic = paisa(1_500_000);
    const benefit = (
      separationType: Parameters<typeof serviceBenefit>[0]["separationType"],
      years: number,
    ) => serviceBenefit({ separationType, basicPaisa: basic, years, days: DAYS });
    expect(benefit("resignation", 4)).toEqual({ daysPerYear: 0, amountPaisa: 0 });
    // 6 years × 14 days × ৳500 a day.
    expect(benefit("resignation", 6)).toEqual({ daysPerYear: 14, amountPaisa: 4_200_000 });
    expect(benefit("resignation", 10).amountPaisa).toBe(15_000_000);
    expect(benefit("termination", 2).amountPaisa).toBe(3_000_000);
    expect(benefit("retirement", 25).daysPerYear).toBe(30);
    expect(benefit("death", 1).amountPaisa).toBe(1_500_000);
    expect(benefit("dismissal", 0).amountPaisa).toBe(0);
    expect(benefit("dismissal", 3).amountPaisa).toBe(2_250_000);
  });

  it("totals earnings and deductions, with absence reducing gross", () => {
    expect(
      payTotals([
        { code: "basic", amountPaisa: 1_500_000 },
        { code: "house_rent", amountPaisa: 750_000 },
        { code: "absence", amountPaisa: -100_000 },
        { code: "overtime", amountPaisa: 43_269 },
        { code: "deduction", amountPaisa: -25_000 },
        { code: "advance", amountPaisa: -200_000 },
      ]),
    ).toEqual({ grossPaisa: 2_193_269, deductionsPaisa: 225_000, netPaisa: 1_968_269 });
  });

  it("validates run and settlement bodies", () => {
    const id = "01a2393f-1cc8-73bf-b62c-26a08c57c44b";
    expect(createPayrollRunBodySchema.parse({ id, period: "2026-11" })).toEqual({
      id,
      period: "2026-11",
      branchId: null,
      festivalBonus: false,
    });
    expect(createPayrollRunBodySchema.safeParse({ id, period: "2026-13" }).success).toBe(false);
    expect(
      createSettlementBodySchema.safeParse({
        id,
        employeeId: id,
        separationType: "resignation",
        leftOn: "2026-11-30",
        noticeShortfallDays: 61,
      }).success,
    ).toBe(false);
  });
});
