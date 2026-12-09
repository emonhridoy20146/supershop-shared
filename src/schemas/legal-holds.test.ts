import { describe, expect, it } from "vitest";
import { createLegalHoldBodySchema } from "./legal-holds";

const id = "019a0000-0000-7000-8000-000000000001";
const subjectId = "019a0000-0000-7000-8000-000000000002";
const base = { id, periodFrom: "2026-01-01", reference: "Case 12/2026", reason: "Court notice" };

describe("legal hold body (VAT-21)", () => {
  it("holds the whole business without naming a record", () => {
    expect(createLegalHoldBodySchema.safeParse({ ...base, subjectType: "business" }).success).toBe(
      true,
    );
    expect(
      createLegalHoldBodySchema.safeParse({ ...base, subjectType: "business", subjectId }).success,
    ).toBe(false);
  });

  it("needs the record for a branch, person or document, and the type for a document", () => {
    expect(createLegalHoldBodySchema.safeParse({ ...base, subjectType: "customer" }).success).toBe(
      false,
    );
    expect(
      createLegalHoldBodySchema.safeParse({ ...base, subjectType: "customer", subjectId }).success,
    ).toBe(true);
    expect(
      createLegalHoldBodySchema.safeParse({ ...base, subjectType: "document", subjectId }).success,
    ).toBe(false);
    expect(
      createLegalHoldBodySchema.safeParse({
        ...base,
        subjectType: "document",
        subjectId,
        documentType: "sale",
      }).success,
    ).toBe(true);
    expect(
      createLegalHoldBodySchema.safeParse({
        ...base,
        subjectType: "customer",
        subjectId,
        documentType: "sale",
      }).success,
    ).toBe(false);
  });

  it("refuses a period that ends before it starts and keeps an open end", () => {
    const parsed = createLegalHoldBodySchema.parse({ ...base, subjectType: "business" });
    expect(parsed.periodTo).toBeNull();
    expect(
      createLegalHoldBodySchema.safeParse({
        ...base,
        subjectType: "business",
        periodTo: "2025-12-31",
      }).success,
    ).toBe(false);
  });
});
