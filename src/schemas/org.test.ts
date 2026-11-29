import { describe, expect, it } from "vitest";
import {
  binSchema,
  branchCodeSchema,
  businessUpdateBodySchema,
  createBranchBodySchema,
  openingHoursSchema,
  tinSchema,
  updateNumberSeriesBodySchema,
  websiteSchema,
} from "./org";

const ID = "01890a5d-ac96-774b-bcce-b302099a8057";
const week = Array.from({ length: 7 }, (_, day) => ({
  day,
  closed: day === 5,
  opens: day === 5 ? null : "09:00",
  closes: day === 5 ? null : "22:00",
}));

describe("tax identifiers", () => {
  it("normalise BIN and TIN digits", () => {
    expect(binSchema.parse("000123456-0101")).toBe("0001234560101");
    expect(binSchema.parse("000123456")).toBe("000123456");
    expect(binSchema.safeParse("12345").success).toBe(false);
    expect(tinSchema.parse("1234 5678 9012")).toBe("123456789012");
    expect(tinSchema.safeParse("12345678901").success).toBe(false);
  });

  it("accepts http(s) websites only", () => {
    expect(websiteSchema.parse("https://shop.example.com")).toBe("https://shop.example.com");
    expect(websiteSchema.safeParse("javascript:alert(1)").success).toBe(false);
  });
});

describe("business update", () => {
  it("needs a change and validates the VAT rate", () => {
    expect(businessUpdateBodySchema.safeParse({}).success).toBe(false);
    expect(
      businessUpdateBodySchema.safeParse({ ifUnmodifiedSince: "2026-11-29T00:00:00.000Z" }).success,
    ).toBe(false);
    expect(
      businessUpdateBodySchema.parse({ vatRegistered: true, defaultVatRateBp: 1500 }),
    ).toMatchObject({
      vatRegistered: true,
    });
    expect(businessUpdateBodySchema.safeParse({ defaultVatRateBp: 15.5 }).success).toBe(false);
  });
});

describe("branches", () => {
  it("upper-cases codes", () => {
    expect(branchCodeSchema.parse(" mn ")).toBe("MN");
    expect(branchCodeSchema.safeParse("M").success).toBe(false);
    expect(branchCodeSchema.safeParse("MAIN1").success).toBe(false);
  });

  it("validates a full week of opening hours, or none", () => {
    expect(openingHoursSchema.parse(week)).toHaveLength(7);
    expect(openingHoursSchema.parse([])).toEqual([]);
    expect(openingHoursSchema.safeParse(week.slice(0, 6)).success).toBe(false);
    const backwards = week.map((day) =>
      day.day === 0 ? { ...day, opens: "22:00", closes: "09:00" } : day,
    );
    expect(openingHoursSchema.safeParse(backwards).success).toBe(false);
    const closedWithTimes = week.map((day) => (day.day === 0 ? { ...day, closed: true } : day));
    expect(openingHoursSchema.safeParse(closedWithTimes).success).toBe(false);
  });

  it("creates with defaults", () => {
    expect(createBranchBodySchema.parse({ id: ID, code: "gz", name: "Gazipur" })).toEqual({
      id: ID,
      code: "GZ",
      name: "Gazipur",
      address: null,
      phone: null,
      email: null,
      openingHours: [],
    });
  });
});

describe("number series update", () => {
  it("validates prefixes and needs a change", () => {
    expect(updateNumberSeriesBodySchema.parse({ prefix: "po" })).toEqual({ prefix: "PO" });
    expect(updateNumberSeriesBodySchema.safeParse({ prefix: "PO-1" }).success).toBe(false);
    expect(updateNumberSeriesBodySchema.safeParse({}).success).toBe(false);
  });
});
