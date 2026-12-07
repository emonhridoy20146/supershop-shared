import { describe, expect, it } from "vitest";
import {
  binSchema,
  branchCodeSchema,
  branchLegalIssues,
  businessUpdateBodySchema,
  closingRuleStatus,
  createBranchBodySchema,
  createRegionBodySchema,
  MAX_REGION_DEPTH,
  openingHoursSchema,
  regionListQuerySchema,
  SHOP_CLOSING_TIME,
  staffingTemplateSchema,
  updateRegionBodySchema,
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
      type: "store",
      address: null,
      location: null,
      phone: null,
      email: null,
      openingHours: [],
      regionId: null,
      format: null,
      sizeClass: null,
      sellingAreaSqft: null,
      hasFreshSection: false,
      counterCount: 0,
      staffingTemplate: [],
      bin: null,
      vatRegistrationType: null,
      vatRegisteredAddress: null,
      invoicePrefix: "",
      nearSensitiveSite: null,
      closingRuleExempt: false,
      closingRuleExemptionRef: null,
      closingRuleExemptUntil: null,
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

describe("branch profile, VAT and closing-hour fields (ORG-10, 12, 15)", () => {
  const base = { id: ID, code: "mn", name: "Main" };

  it("defaults the new fields so existing clients keep working", () => {
    const parsed = createBranchBodySchema.parse(base);
    expect(parsed).toMatchObject({
      regionId: null,
      format: null,
      hasFreshSection: false,
      counterCount: 0,
      staffingTemplate: [],
      invoicePrefix: "",
      closingRuleExempt: false,
      closingRuleExemptionRef: null,
    });
  });

  it("needs a BIN for unit registration and a gazette reference for an exemption", () => {
    const unit = createBranchBodySchema.safeParse({ ...base, vatRegistrationType: "unit" });
    expect(unit.success).toBe(false);
    expect(unit.error?.issues[0]?.path).toEqual(["bin"]);
    expect(
      createBranchBodySchema.safeParse({
        ...base,
        vatRegistrationType: "unit",
        bin: "000123456-0102",
      }).success,
    ).toBe(true);
    const exempt = createBranchBodySchema.safeParse({ ...base, closingRuleExempt: true });
    expect(exempt.error?.issues[0]?.path).toEqual(["closingRuleExemptionRef"]);
    expect(
      branchLegalIssues({
        bin: null,
        vatRegistrationType: "central",
        closingRuleExempt: false,
        closingRuleExemptionRef: null,
      }),
    ).toEqual([]);
  });

  it("validates the staffing template and the invoice prefix", () => {
    expect(
      staffingTemplateSchema.safeParse([
        { position: "Cashier", headcount: 4 },
        { position: "cashier", headcount: 1 },
      ]).success,
    ).toBe(false);
    expect(createBranchBodySchema.parse({ ...base, invoicePrefix: "gz" }).invoicePrefix).toBe("GZ");
    expect(createBranchBodySchema.safeParse({ ...base, invoicePrefix: "GZ-1" }).success).toBe(
      false,
    );
  });

  it("reports the 8 pm closing rule as compliant, exempt or breached", () => {
    const late = week; // closes 22:00
    const early = week.map((day) => (day.closed ? day : { ...day, closes: "20:00" }));
    const today = "2026-11-29";
    const status = (
      openingHours: typeof week,
      closingRuleExempt: boolean,
      closingRuleExemptUntil: string | null,
    ) => closingRuleStatus({ openingHours, closingRuleExempt, closingRuleExemptUntil }, today);
    expect(SHOP_CLOSING_TIME).toBe("20:00");
    expect(status(early, false, null)).toBe("compliant");
    expect(status(late, false, null)).toBe("breach");
    expect(status(late, true, null)).toBe("exempt");
    expect(status(late, true, "2026-11-29")).toBe("exempt");
    expect(status(late, true, "2026-11-28")).toBe("breach");
    expect(status([], false, null)).toBe("compliant");
  });
});

describe("regions (ORG-11)", () => {
  it("normalises codes and accepts a root filter", () => {
    expect(
      createRegionBodySchema.parse({ id: ID, code: "dhk-n".replace("-", ""), name: "Dhaka North" }),
    ).toMatchObject({ code: "DHKN", parentId: null });
    expect(createRegionBodySchema.safeParse({ id: ID, code: "D", name: "X" }).success).toBe(false);
    expect(regionListQuerySchema.parse({ parentId: "root" }).parentId).toBe("root");
    expect(updateRegionBodySchema.safeParse({}).success).toBe(false);
    expect(MAX_REGION_DEPTH).toBe(3);
  });
});
