import { describe, expect, it } from "vitest";
import { STATUTORY_DEFINITIONS } from "./statutory";
import {
  maternityDailyRate,
  maternityEndsOn,
  salaryTax,
  salaryTaxProfileBodySchema,
} from "./hr-statutory";

const value = (key: keyof typeof STATUTORY_DEFINITIONS) => STATUTORY_DEFINITIONS[key].defaultValue;
const params = {
  exemptShareBp: value("tax.salaryExemptShareBp"),
  exemptCapPaisa: value("tax.salaryExemptCapPaisa"),
  thresholdPaisa: value("tax.thresholdPaisa"),
  thresholdWomenPaisa: value("tax.thresholdWomenPaisa"),
  slabs: [1, 2, 3, 4, 5].map((n) => ({
    widthPaisa: value(`tax.slab${n}WidthPaisa` as keyof typeof STATUTORY_DEFINITIONS),
    rateBp: value(`tax.slab${n}RateBp` as keyof typeof STATUTORY_DEFINITIONS),
  })),
  topRateBp: value("tax.topRateBp"),
  rebateRateBp: value("tax.rebateRateBp"),
  rebateInvestmentRateBp: value("tax.rebateInvestmentRateBp"),
  rebateCapPaisa: value("tax.rebateCapPaisa"),
  minimumTaxPaisa: value("tax.minimumTaxPaisa"),
};

describe("salary tax (HRM-17)", () => {
  it("exempts a third, taxes the slabs above the nil band and spreads it over the year", () => {
    // ৳60,000 a month = ৳7,20,000; a third (৳2,40,000) exempt → ৳4,80,000 taxable;
    // ৳3,50,000 nil, ৳1,00,000 at 5 % = ৳5,000, ৳30,000 at 10 % = ৳3,000 → ৳8,000.
    const man = salaryTax({
      annualIncomePaisa: 72_000_000,
      female: false,
      investmentPaisa: 0,
      params,
    });
    expect(man).toEqual({
      annualIncomePaisa: 72_000_000,
      exemptPaisa: 23_997_600,
      taxableIncomePaisa: 48_002_400,
      grossTaxPaisa: 800_240,
      rebatePaisa: 0,
      annualTaxPaisa: 800_240,
      monthlyPaisa: 66_687,
    });
    // A woman's nil band is ৳4,00,000; ৳80,000 at 5 % = ৳4,000 → the minimum ৳3,000 does not bite.
    expect(
      salaryTax({ annualIncomePaisa: 72_000_000, female: true, investmentPaisa: 0, params })
        .grossTaxPaisa,
    ).toBe(400_120);
    // A rebate of 15 % of ৳20,000 invested = ৳3,000, but at least the minimum tax is paid.
    const rebated = salaryTax({
      annualIncomePaisa: 72_000_000,
      female: true,
      investmentPaisa: 2_000_000,
      params,
    });
    expect(rebated).toMatchObject({ rebatePaisa: 300_000, annualTaxPaisa: 300_000 });
    // Below the nil band: nothing, and no minimum tax.
    expect(
      salaryTax({ annualIncomePaisa: 36_000_000, female: false, investmentPaisa: 0, params })
        .annualTaxPaisa,
    ).toBe(0);
    // The exemption stops at its cap; the top rate applies above the slabs.
    const high = salaryTax({
      annualIncomePaisa: 1_000_000_000,
      female: false,
      investmentPaisa: 0,
      params,
    });
    expect(high.exemptPaisa).toBe(45_000_000);
    // ৳1,00,00,000 − ৳4,50,000 = ৳95,50,000 taxable; ৳3,50,000 nil, ৳35,00,000 in the slabs, ৳57,00,000 at 30 %.
    expect(high.grossTaxPaisa).toBe(
      500_000 + 4_000_000 + 7_500_000 + 10_000_000 + 50_000_000 + 171_000_000,
    );
    expect(salaryTaxProfileBodySchema.safeParse({ mode: "fixed" }).success).toBe(false);
  });
});

describe("maternity (HRM-15)", () => {
  it("rates the day on wages over days worked and counts the leave", () => {
    expect(maternityDailyRate(4_500_000, 77)).toBe(58_442);
    expect(maternityDailyRate(1_000, 0)).toBe(0);
    expect(maternityEndsOn("2026-12-01", 120)).toBe("2027-03-30");
  });
});
