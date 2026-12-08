import { describe, expect, it } from "vitest";
import {
  approveVatRateChangeBodySchema,
  createVatRateChangeBodySchema,
  rejectVatRateChangeBodySchema,
} from "./vat-rate-changes";

const ID = "01a252dd-6617-7529-9cca-80290e7a7376";
const PRODUCT = "01a252dd-6621-74fe-b336-6b88efa5380f";

describe("VAT-rate change requests (AUTH-16, D-189)", () => {
  it("needs a rate, the exemption flag and a reason", () => {
    expect(
      createVatRateChangeBodySchema.safeParse({
        id: ID,
        productId: PRODUCT,
        vatRateBp: 750,
        vatExempt: false,
        reason: "SRO 2026 reduced rate",
      }).success,
    ).toBe(true);
    expect(
      createVatRateChangeBodySchema.safeParse({ id: ID, productId: PRODUCT, vatRateBp: 750 })
        .success,
    ).toBe(false);
    expect(
      createVatRateChangeBodySchema.safeParse({
        id: ID,
        productId: PRODUCT,
        vatRateBp: 10_001,
        vatExempt: false,
        reason: "Too high",
      }).success,
    ).toBe(false);
  });

  it("names which approval is given, and a rejection needs a reason", () => {
    expect(approveVatRateChangeBodySchema.safeParse({ as: "vat" }).success).toBe(true);
    expect(approveVatRateChangeBodySchema.safeParse({ as: "finance" }).success).toBe(true);
    expect(approveVatRateChangeBodySchema.safeParse({ as: "owner" }).success).toBe(false);
    expect(rejectVatRateChangeBodySchema.safeParse({}).success).toBe(false);
  });
});
