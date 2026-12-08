import { describe, expect, it } from "vitest";
import { createFunderClaimBodySchema } from "./funder-claims";

const ID = "0190a3b4-1c2d-7e3f-8a9b-0c1d2e3f4a5b";
const base = { id: ID, funderId: ID, from: "2026-11-01", to: "2026-11-30" };

describe("funder claim body (D-192)", () => {
  it("takes a bank claim over a period", () => {
    expect(createFunderClaimBodySchema.safeParse({ ...base, source: "bank" }).success).toBe(true);
  });

  it("needs the paying supplier for a brand, and only for a brand", () => {
    const brand = createFunderClaimBodySchema.safeParse({ ...base, source: "brand" });
    expect(brand.error?.issues.map((issue) => issue.path.join("."))).toEqual(["supplierId"]);
    const supplier = createFunderClaimBodySchema.safeParse({
      ...base,
      source: "supplier",
      supplierId: ID,
    });
    expect(supplier.success).toBe(false);
  });

  it("refuses a period that ends before it starts", () => {
    const res = createFunderClaimBodySchema.safeParse({ ...base, source: "mfs", to: "2026-10-01" });
    expect(res.error?.issues.map((issue) => issue.path.join("."))).toEqual(["to"]);
  });
});
