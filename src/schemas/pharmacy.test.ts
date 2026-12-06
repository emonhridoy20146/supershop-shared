import { describe, expect, it } from "vitest";
import { createProductBodySchema } from "./catalog";
import { createPrescriptionBodySchema, needsPrescription } from "./pharmacy";

const ID = "01936b7e-0000-7000-8000-000000000001";
const OTHER = "01936b7e-0000-7000-8000-000000000002";

describe("pharmacy schemas (7.X1)", () => {
  it("prescription-only and controlled drugs need a prescription", () => {
    expect(needsPrescription("otc")).toBe(false);
    expect(needsPrescription("prescription")).toBe(true);
    expect(needsPrescription("controlled")).toBe(true);
    expect(needsPrescription(null)).toBe(false);
  });

  it("a prescription lists each medicine once", () => {
    const body = {
      id: ID,
      branchId: OTHER,
      patientName: "Rahim",
      prescriberName: "Dr. Karim",
      prescriberRegNo: "A-12345",
      issuedOn: "2026-12-01",
      items: [
        { variantId: OTHER, qtyMilli: 10_000 },
        { variantId: OTHER, qtyMilli: 5_000 },
      ],
    };
    expect(createPrescriptionBodySchema.safeParse(body).success).toBe(false);
    expect(
      createPrescriptionBodySchema.safeParse({ ...body, items: [body.items[0]] }).success,
    ).toBe(true);
  });

  it("a medicine must be expiry-tracked", () => {
    const product = {
      id: ID,
      name: "Napa 500",
      categoryId: OTHER,
      baseUnitId: OTHER,
      saleType: "piece",
      vatRateBp: 0,
      drug: { drugClass: "otc", genericName: "Paracetamol" },
      variants: [{ id: OTHER, name: "Strip", pricePaisa: 1200 }],
    };
    const parsed = createProductBodySchema.safeParse(product);
    expect(parsed.success).toBe(false);
    expect(parsed.error?.issues.some((issue) => issue.path[0] === "trackExpiry")).toBe(true);
    expect(createProductBodySchema.safeParse({ ...product, trackExpiry: true }).success).toBe(
      true,
    );
  });
});
