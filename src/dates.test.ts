import { describe, expect, it } from "vitest";
import {
  addBusinessDays,
  addMonths,
  businessDateEnd,
  businessDateOf,
  businessDateStart,
  businessDaysBetween,
  isBusinessDate,
  yymmOf,
  fiscalYearOf,
} from "./dates";

describe("isBusinessDate", () => {
  it("accepts real calendar dates", () => {
    expect(isBusinessDate("2026-11-29")).toBe(true);
    expect(isBusinessDate("2028-02-29")).toBe(true);
  });

  it("rejects impossible dates and other formats", () => {
    for (const value of ["2026-02-30", "2027-02-29", "2026-13-01", "2026-00-10", "2026-1-5"]) {
      expect(isBusinessDate(value), value).toBe(false);
    }
    expect(isBusinessDate("29/11/2026")).toBe(false);
    expect(isBusinessDate("2026-11-29T00:00:00Z")).toBe(false);
    expect(isBusinessDate("")).toBe(false);
  });
});

describe("businessDateOf", () => {
  it("uses the Asia/Dhaka calendar date (UTC+6)", () => {
    // 17:59:59 UTC is 23:59:59 in Dhaka: still the same day.
    expect(businessDateOf(new Date("2026-11-29T17:59:59.999Z"))).toBe("2026-11-29");
    // 18:00 UTC is midnight in Dhaka: the next business date.
    expect(businessDateOf(new Date("2026-11-29T18:00:00.000Z"))).toBe("2026-11-30");
    // Early morning in Dhaka is still the previous UTC day.
    expect(businessDateOf(new Date("2026-11-28T20:30:00.000Z"))).toBe("2026-11-29");
  });

  it("crosses month and year boundaries", () => {
    expect(businessDateOf(new Date("2026-12-31T18:00:00.000Z"))).toBe("2027-01-01");
  });

  it("rejects an invalid instant", () => {
    expect(() => businessDateOf(new Date("nope"))).toThrow(RangeError);
  });
});

describe("business day boundaries", () => {
  it("starts at 00:00 Dhaka, which is 18:00 UTC the day before", () => {
    expect(businessDateStart("2026-11-29").toISOString()).toBe("2026-11-28T18:00:00.000Z");
    expect(businessDateEnd("2026-11-29").toISOString()).toBe("2026-11-29T18:00:00.000Z");
  });

  it("round-trips with businessDateOf", () => {
    expect(businessDateOf(businessDateStart("2026-03-01"))).toBe("2026-03-01");
    expect(businessDateOf(new Date(businessDateEnd("2026-03-01").getTime() - 1))).toBe(
      "2026-03-01",
    );
  });

  it("rejects invalid dates", () => {
    expect(() => businessDateStart("2026-02-30")).toThrow(RangeError);
  });
});

describe("date arithmetic", () => {
  it("adds and subtracts days across months and leap years", () => {
    expect(addBusinessDays("2026-11-29", 7)).toBe("2026-12-06");
    expect(addBusinessDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addBusinessDays("2026-01-01", -1)).toBe("2025-12-31");
    expect(addBusinessDays("2026-01-01", 0)).toBe("2026-01-01");
  });

  it("counts days between dates", () => {
    expect(businessDaysBetween("2026-11-01", "2026-11-29")).toBe(28);
    expect(businessDaysBetween("2026-11-29", "2026-11-01")).toBe(-28);
    expect(businessDaysBetween("2026-11-29", "2026-11-29")).toBe(0);
  });

  it("rejects fractional days", () => {
    expect(() => addBusinessDays("2026-11-29", 1.5)).toThrow(RangeError);
  });
});

describe("yymmOf", () => {
  it("formats the year and month for document numbers", () => {
    expect(yymmOf("2026-12-01")).toBe("2612");
    expect(yymmOf("2030-01-31")).toBe("3001");
  });
});

describe("fiscalYearOf", () => {
  it("puts July to June in one fiscal year (ORG-16)", () => {
    expect(fiscalYearOf("2026-07-01")).toEqual({
      startYear: 2026,
      startsOn: "2026-07-01",
      endsOn: "2027-06-30",
      code: "2627",
      label: "FY 2026-27",
    });
    expect(fiscalYearOf("2027-06-30").code).toBe("2627");
    expect(fiscalYearOf("2026-06-30").code).toBe("2526");
    expect(fiscalYearOf("2026-12-31").startYear).toBe(2026);
  });

  it("follows the business's start month, including a calendar year", () => {
    expect(fiscalYearOf("2026-03-31", 4)).toMatchObject({
      startYear: 2025,
      startsOn: "2025-04-01",
      endsOn: "2026-03-31",
      code: "2526",
    });
    expect(fiscalYearOf("2026-11-29", 1)).toMatchObject({
      startYear: 2026,
      startsOn: "2026-01-01",
      endsOn: "2026-12-31",
      code: "2626",
      label: "FY 2026",
    });
    expect(fiscalYearOf("2028-02-29", 3).endsOn).toBe("2028-02-29");
  });

  it("crosses the century in the code", () => {
    expect(fiscalYearOf("2099-08-01").code).toBe("9900");
  });

  it("rejects bad dates and months", () => {
    expect(() => fiscalYearOf("2026-02-30")).toThrow(RangeError);
    expect(() => fiscalYearOf("2026-07-01", 0)).toThrow(RangeError);
    expect(() => fiscalYearOf("2026-07-01", 13)).toThrow(RangeError);
    expect(() => fiscalYearOf("2026-07-01", 6.5)).toThrow(RangeError);
  });
});

describe("addMonths (CAT-15 warranty)", () => {
  it("adds calendar months and clamps to the month's last day", () => {
    expect(addMonths("2026-12-02", 12)).toBe("2027-12-02");
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2028-01-31", 1)).toBe("2028-02-29");
    expect(addMonths("2026-11-30", 3)).toBe("2027-02-28");
    expect(addMonths("2026-03-31", -1)).toBe("2026-02-28");
    expect(addMonths("2026-06-15", 120)).toBe("2036-06-15");
  });

  it("refuses a bad date or part months", () => {
    expect(() => addMonths("2026-02-30", 1)).toThrow();
    expect(() => addMonths("2026-02-01", 1.5)).toThrow();
  });
});
