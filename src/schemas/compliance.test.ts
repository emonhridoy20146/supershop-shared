import { describe, expect, it } from "vitest";
import {
  createInspectionBodySchema,
  createLicenceBodySchema,
  expiryState,
  filingStatus,
  fiscalQuarterOf,
  recordFilingBodySchema,
} from "./compliance";

const ID = "0194f1c2-7a3b-7c00-8000-000000000001";

describe("compliance (CMP-01…05)", () => {
  it("states expiry with the notice window", () => {
    expect(expiryState(null, "2026-12-03", 30)).toBe("no_expiry");
    expect(expiryState("2026-12-02", "2026-12-03", 30)).toBe("expired");
    expect(expiryState("2027-01-02", "2026-12-03", 30)).toBe("expiring");
    expect(expiryState("2027-01-03", "2026-12-03", 30)).toBe("valid");
  });

  it("dates filings and quarters", () => {
    expect(filingStatus("2026-12-15", null, "2026-12-03")).toBe("upcoming");
    expect(filingStatus("2026-12-10", null, "2026-12-03")).toBe("due");
    expect(filingStatus("2026-12-02", null, "2026-12-03")).toBe("overdue");
    expect(filingStatus("2026-12-02", "2026-12-01", "2026-12-03")).toBe("done");
    expect(fiscalQuarterOf("2026-07")).toBe("2026-Q1");
    expect(fiscalQuarterOf("2026-12")).toBe("2026-Q2");
    expect(fiscalQuarterOf("2027-03")).toBe("2026-Q3");
    expect(fiscalQuarterOf("2027-06")).toBe("2026-Q4");
  });

  it("checks the forms", () => {
    const licence = { id: ID, kind: "fire_licence", title: "Fire", number: "F-1" };
    expect(createLicenceBodySchema.safeParse(licence).success).toBe(false);
    expect(
      createLicenceBodySchema.safeParse({ ...licence, branchId: ID, legalEntityId: ID }).success,
    ).toBe(false);
    expect(createLicenceBodySchema.parse({ ...licence, branchId: ID }).renewalLeadDays).toBe(60);
    const visit = {
      id: ID,
      branchId: ID,
      visitedOn: "2026-12-01",
      authority: "mobile_court",
      findings: "Expired goods on shelf",
    };
    expect(createInspectionBodySchema.safeParse({ ...visit, outcome: "fine" }).success).toBe(false);
    expect(
      createInspectionBodySchema.safeParse({ ...visit, outcome: "warning", finePaisa: 100 })
        .success,
    ).toBe(false);
    expect(
      createInspectionBodySchema.safeParse({ ...visit, outcome: "fine", finePaisa: 500_000 })
        .success,
    ).toBe(true);
    const filing = { id: ID, filedOn: "2026-12-10", reference: "ACK-1" };
    expect(
      recordFilingBodySchema.safeParse({ ...filing, kind: "vat_return", period: "2026-Q2" })
        .success,
    ).toBe(false);
    expect(
      recordFilingBodySchema.safeParse({
        ...filing,
        kind: "tds_quarterly_return",
        period: "2026-Q2",
      }).success,
    ).toBe(true);
  });
});
