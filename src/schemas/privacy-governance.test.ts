import { describe, expect, it } from "vitest";
import {
  assessBreachBodySchema,
  breachNoticesFor,
  createProcessingActivityBodySchema,
  reportBreachBodySchema,
} from "./privacy-governance";

const id = "01a25a00-0000-7000-8000-000000000001";

describe("privacy governance schemas (CUS-14, D-243)", () => {
  it("needs a subject, a data class and a lawful basis for an activity", () => {
    const body = {
      id,
      name: "Loyalty programme",
      purpose: "Points for purchases",
      lawfulBasis: "consent",
      subjects: ["customer"],
      dataClasses: ["identity", "contact", "behavioural"],
      recipients: ["SMS gateway"],
      retention: "Six years after the last purchase",
      securityMeasures: "Sealed phone numbers, role-based access",
      ownerId: id,
    };
    expect(createProcessingActivityBodySchema.parse(body).transfersAbroad).toBeNull();
    expect(createProcessingActivityBodySchema.safeParse({ ...body, subjects: [] }).success).toBe(
      false,
    );
    expect(
      createProcessingActivityBodySchema.safeParse({ ...body, lawfulBasis: "because" }).success,
    ).toBe(false);
  });

  it("takes a breach report with a found time and an assessment with a risk", () => {
    const report = reportBreachBodySchema.parse({
      id,
      title: "Lost receipt book",
      description: "A delivery rider lost the day's delivery sheets",
      detectedAt: "2026-12-09T10:00:00+06:00",
    });
    expect(report.dataClasses).toEqual([]);
    expect(
      assessBreachBodySchema.safeParse({
        risk: "severe",
        dataClasses: ["contact"],
        subjectsAffected: 40,
        note: "Names and phones",
      }).success,
    ).toBe(false);
  });

  it("asks the authority for medium and high risk and the people for high", () => {
    expect(breachNoticesFor(null)).toEqual({ authority: false, subjects: false });
    expect(breachNoticesFor("low")).toEqual({ authority: false, subjects: false });
    expect(breachNoticesFor("medium")).toEqual({ authority: true, subjects: false });
    expect(breachNoticesFor("high")).toEqual({ authority: true, subjects: true });
  });
});
