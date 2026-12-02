import { describe, expect, it } from "vitest";
import {
  checkoutBodySchema,
  createStaffOrderBodySchema,
  putCartBodySchema,
  storeZoneMatchQuerySchema,
} from "./store";

const branchId = "01938a3e-5f1c-7a2b-8c3d-4e5f6a7b8c9d";
const variantId = "01938a3e-5f1c-7a2b-8c3d-4e5f6a7b8c9e";

describe("storefront inputs (ONL-02…04)", () => {
  it("needs an address for delivery and a date with a slot", () => {
    const base = { id: branchId, branchId, fulfilment: "delivery" as const };
    expect(checkoutBodySchema.safeParse(base).success).toBe(false);
    const address = { line: "12 College Road", area: "Sadar" };
    const parsed = checkoutBodySchema.parse({ ...base, address });
    expect(parsed).toMatchObject({ paymentMethod: "cod", couponCodes: [], pointsToRedeem: 0 });
    expect(checkoutBodySchema.safeParse({ ...base, address, slotId: variantId }).success).toBe(
      false,
    );
    expect(
      checkoutBodySchema.safeParse({ ...base, address, slotId: variantId, slotDate: "2026-12-03" })
        .success,
    ).toBe(true);
    expect(checkoutBodySchema.safeParse({ ...base, fulfilment: "pickup" }).success).toBe(true);
  });

  it("refuses a product twice in a cart and a zone search without area or postcode", () => {
    const line = { variantId, qtyMilli: 1000 };
    expect(putCartBodySchema.safeParse({ branchId, lines: [line, line] }).success).toBe(false);
    expect(putCartBodySchema.safeParse({ branchId, lines: [] }).success).toBe(true);
    expect(storeZoneMatchQuerySchema.safeParse({}).success).toBe(false);
    expect(storeZoneMatchQuerySchema.safeParse({ postcode: "5700" }).success).toBe(true);
    expect(storeZoneMatchQuerySchema.safeParse({ postcode: "57" }).success).toBe(false);
  });
});

describe("staff orders (ONL-12)", () => {
  it("need exactly one way to name the customer and at least one line", () => {
    const base = {
      id: branchId,
      branchId,
      fulfilment: "pickup" as const,
      source: "phone" as const,
      lines: [{ variantId, qtyMilli: 1000 }],
    };
    expect(createStaffOrderBodySchema.safeParse(base).success).toBe(false);
    expect(createStaffOrderBodySchema.safeParse({ ...base, customerId: variantId }).success).toBe(
      true,
    );
    expect(
      createStaffOrderBodySchema.safeParse({
        ...base,
        customer: { phone: "01712345678", name: "Caller" },
      }).success,
    ).toBe(true);
    expect(
      createStaffOrderBodySchema.safeParse({ ...base, customerId: variantId, lines: [] }).success,
    ).toBe(false);
  });
});
