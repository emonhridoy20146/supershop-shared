import { describe, expect, it } from "vitest";
import { loginBodySchema } from "./auth";
import {
  createSupplierUserBodySchema,
  portalPurchaseOrderListQuerySchema,
  portalStatementQuerySchema,
} from "./supplier-portal";

describe("supplier portal schemas", () => {
  it("needs a phone or an e-mail for a portal user", () => {
    expect(createSupplierUserBodySchema.safeParse({ name: "Rahim" }).success).toBe(false);
    expect(
      createSupplierUserBodySchema.parse({ name: "Rahim", email: "Sales@Example.com" }).email,
    ).toBe("sales@example.com");
    expect(
      createSupplierUserBodySchema.safeParse({ name: "R", phone: "01711000000" }).success,
    ).toBe(true);
  });

  it("limits statements to a year and hides drafts", () => {
    expect(
      portalStatementQuerySchema.safeParse({ from: "2026-01-01", to: "2026-12-31" }).success,
    ).toBe(true);
    expect(
      portalStatementQuerySchema.safeParse({ from: "2025-01-01", to: "2026-12-31" }).success,
    ).toBe(false);
    expect(portalStatementQuerySchema.safeParse({ from: "2026-01-01" }).success).toBe(false);
    expect(portalPurchaseOrderListQuerySchema.safeParse({ status: "draft" }).success).toBe(false);
  });

  it("signs in staff by default", () => {
    expect(loginBodySchema.parse({ identifier: "x", password: "y" }).audience).toBe("staff");
  });
});
