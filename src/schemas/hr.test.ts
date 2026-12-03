import { describe, expect, it } from "vitest";
import {
  distanceMeters,
  leaveDays,
  minutesOf,
  punchesToDays,
  rosterWeekProblems,
  shiftMinutes,
  createEmployeeBodySchema,
  createSalaryStructureBodySchema,
  maskTail,
  nidSchema,
  salaryTotals,
  structureOn,
} from "./hr";

const ID = "0194f1c2-7a3b-7c00-8000-000000000001";

describe("HR core (HRM-01, HRM-02)", () => {
  it("adds gross and deductions of a salary structure", () => {
    expect(
      salaryTotals([
        { component: "basic", amountPaisa: 1_000_000 },
        { component: "house_rent", amountPaisa: 500_000 },
        { component: "medical", amountPaisa: 75_000 },
        { component: "deduction", amountPaisa: 25_000 },
      ]),
    ).toEqual({ grossPaisa: 1_575_000, deductionsPaisa: 25_000, netPaisa: 1_550_000 });
  });

  it("finds the structure in force on a day", () => {
    const list = [{ effectiveFrom: "2026-01-01" }, { effectiveFrom: "2026-07-01" }];
    expect(structureOn(list, "2025-12-31")).toBeNull();
    expect(structureOn(list, "2026-06-30")).toEqual({ effectiveFrom: "2026-01-01" });
    expect(structureOn(list, "2026-07-01")).toEqual({ effectiveFrom: "2026-07-01" });
  });

  it("masks and checks personal numbers", () => {
    expect(maskTail("1234567890123")).toBe("••••0123");
    expect(maskTail("12")).toBe("••••");
    expect(maskTail(null)).toBeNull();
    expect(nidSchema.parse("199 1234 5678 90")).toBe("1991234567890");
    expect(nidSchema.safeParse("12345").success).toBe(false);
  });

  it("needs the details of how an employee is paid, and a basic", () => {
    const base = { id: ID, name: "Rahima Khatun", branchId: ID, joinedOn: "2026-01-10" };
    expect(createEmployeeBodySchema.parse(base)).toMatchObject({
      paymentMethod: "cash",
      gender: null,
    });
    expect(createEmployeeBodySchema.safeParse({ ...base, paymentMethod: "bank" }).success).toBe(
      false,
    );
    expect(
      createEmployeeBodySchema.safeParse({
        ...base,
        paymentMethod: "mfs",
        mfsProvider: "bKash",
        mfsNumber: "01712345678",
      }).success,
    ).toBe(true);
    const structure = {
      id: ID,
      effectiveFrom: "2026-01-01",
      components: [{ component: "house_rent", amountPaisa: 5000 }],
    };
    expect(createSalaryStructureBodySchema.safeParse(structure).success).toBe(false);
    expect(
      createSalaryStructureBodySchema.safeParse({
        ...structure,
        components: [
          { component: "basic", amountPaisa: 10_000 },
          { component: "basic", amountPaisa: 5000 },
        ],
      }).success,
    ).toBe(false);
  });
});

describe("rosters, attendance and leave (HRM-03, 04, 05, 13)", () => {
  it("measures shifts, past midnight too", () => {
    expect(minutesOf("09:30")).toBe(570);
    expect(shiftMinutes("09:00", "17:30")).toBe(510);
    expect(shiftMinutes("22:00", "06:00")).toBe(480);
  });

  it("holds a week to 10 h a day, 60 h a week and a day off", () => {
    const day = (workDate: string, minutes: number, isDayOff = false) => ({
      workDate,
      minutes,
      isDayOff,
    });
    const week = [
      "2026-11-02",
      "2026-11-03",
      "2026-11-04",
      "2026-11-05",
      "2026-11-06",
      "2026-11-07",
    ];
    expect(
      rosterWeekProblems(
        "2026-11-02",
        week.map((date) => day(date, 600)),
      ),
    ).toEqual([]);
    expect(
      rosterWeekProblems(
        "2026-11-02",
        [...week, "2026-11-08"].map((date) => day(date, 480)),
      ),
    ).toEqual(["no_day_off"]);
    expect(rosterWeekProblems("2026-11-02", [day("2026-11-02", 660)])).toEqual(["day_over_10h"]);
    expect(
      rosterWeekProblems(
        "2026-11-02",
        week.map((date) => day(date, 610)),
      ),
    ).toEqual(["day_over_10h", "week_over_60h"]);
  });

  it("measures distance for the clock-in area", () => {
    // Two points about 1.11 km apart along a meridian near Dhaka.
    expect(distanceMeters({ lat: 23.8, lng: 90.4 }, { lat: 23.81, lng: 90.4 })).toBe(1112);
    expect(distanceMeters({ lat: 23.8, lng: 90.4 }, { lat: 23.8, lng: 90.4 })).toBe(0);
  });

  it("counts leave days without holidays, and half days", () => {
    const holidays = new Set(["2026-12-16"]);
    expect(leaveDays("2026-12-14", "2026-12-18", holidays)).toBe(4);
    expect(leaveDays("2026-12-15", "2026-12-15", holidays, true)).toBe(0.5);
    expect(leaveDays("2026-12-16", "2026-12-16", holidays, true)).toBe(0);
  });

  it("takes a device's first and last punch of the day", () => {
    const days = punchesToDays([
      { code: "E00001", day: "2026-12-01", time: "09:02" },
      { code: "E00001", day: "2026-12-01", time: "13:00" },
      { code: "E00001", day: "2026-12-01", time: "18:05" },
      { code: "E00002", day: "2026-12-01", time: "08:55" },
    ]);
    expect(days.get("E00001|2026-12-01")).toEqual({
      code: "E00001",
      day: "2026-12-01",
      first: "09:02",
      last: "18:05",
    });
    expect(days.get("E00002|2026-12-01")).toMatchObject({ first: "08:55", last: "08:55" });
  });
});
