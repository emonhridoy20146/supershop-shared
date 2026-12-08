import { describe, expect, it } from "vitest";
import { recordConsentBodySchema } from "./messaging";
import { ageOn, consentKeywordOf, effectiveConsentEvents, isMinorOn } from "./privacy";

describe("ageOn / isMinorOn (CUS-13)", () => {
  it("counts whole years and the birthday itself", () => {
    expect(ageOn("2008-12-08", "2026-12-07")).toBe(17);
    expect(ageOn("2008-12-08", "2026-12-08")).toBe(18);
    expect(ageOn("2008-02-29", "2026-02-28")).toBe(17);
    expect(ageOn("2008-02-29", "2026-03-01")).toBe(18);
  });
  it("treats an unknown birth date as an adult", () => {
    expect(isMinorOn(null, "2026-12-08", 18)).toBe(false);
    expect(isMinorOn("2010-01-01", "2026-12-08", 18)).toBe(true);
    expect(isMinorOn("2006-01-01", "2026-12-08", 21)).toBe(true);
  });
});

describe("effectiveConsentEvents (CUS-13)", () => {
  const events = [
    { purpose: "marketing" as const, action: "grant" as const, guardianName: null },
    { purpose: "loyalty" as const, action: "grant" as const, guardianName: "Rina Akter" },
    { purpose: "profiling" as const, action: "withdraw" as const, guardianName: null },
    { purpose: "fulfilment" as const, action: "grant" as const, guardianName: null },
  ];
  it("drops a minor's own yes but keeps withdrawals and guardian grants", () => {
    expect(effectiveConsentEvents(events, true).map((e) => e.purpose)).toEqual([
      "loyalty",
      "profiling",
      "fulfilment",
    ]);
    expect(effectiveConsentEvents(events, false)).toHaveLength(4);
  });
});

describe("consentKeywordOf (CUS-08)", () => {
  it("reads stop and start words", () => {
    expect(consentKeywordOf(" stop! ")).toEqual({
      action: "withdraw",
      purposes: ["marketing"],
      everyChannel: true,
    });
    expect(consentKeywordOf("Stop   All")?.purposes).toEqual(["marketing", "profiling", "loyalty"]);
    expect(consentKeywordOf("বন্ধ সব")?.purposes).toHaveLength(3);
    expect(consentKeywordOf("start")).toMatchObject({ action: "grant", everyChannel: false });
    expect(consentKeywordOf("hello")).toBeNull();
  });
});

describe("guardian on a consent record", () => {
  it("validates the guardian's mobile and relationship", () => {
    const base = {
      id: "0190f0e0-0000-7000-8000-000000000001",
      customerId: "0190f0e0-0000-7000-8000-000000000002",
      purpose: "marketing",
      action: "grant",
      source: "counter",
    };
    expect(recordConsentBodySchema.parse(base).guardian).toBeNull();
    expect(
      recordConsentBodySchema.safeParse({
        ...base,
        guardian: { name: "Rina Akter", phone: "01711000000", relationship: "mother" },
      }).success,
    ).toBe(true);
    expect(
      recordConsentBodySchema.safeParse({
        ...base,
        guardian: { name: "Rina", phone: "123", relationship: "aunt" },
      }).success,
    ).toBe(false);
  });
});
