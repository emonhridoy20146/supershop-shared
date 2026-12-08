import { describe, expect, it } from "vitest";
import {
  PORTAL_FORECAST_DEFAULT_DAYS,
  portalForecastQuerySchema,
  portalFunderClaimListQuerySchema,
  portalNearExpiryQuerySchema,
  portalPromotionResultsQuerySchema,
  portalScorecardQuerySchema,
  portalSellThroughQuerySchema,
} from "./supplier-insights";

describe("supplier portal insights queries (D-211)", () => {
  it("bounds the sell-through period to a quarter", () => {
    expect(
      portalSellThroughQuerySchema.safeParse({ from: "2026-09-01", to: "2026-11-30" }).success,
    ).toBe(true);
    expect(
      portalSellThroughQuerySchema.safeParse({ from: "2026-08-01", to: "2026-11-30" }).success,
    ).toBe(false);
    expect(
      portalSellThroughQuerySchema.safeParse({ from: "2026-11-30", to: "2026-11-01" }).success,
    ).toBe(false);
    expect(portalSellThroughQuerySchema.safeParse({}).success).toBe(true);
  });

  it("bounds promotion results and the scorecard to a year", () => {
    expect(
      portalPromotionResultsQuerySchema.safeParse({ from: "2026-01-01", to: "2026-12-31" }).success,
    ).toBe(true);
    expect(
      portalScorecardQuerySchema.safeParse({ from: "2025-01-01", to: "2026-12-31" }).success,
    ).toBe(false);
  });

  it("takes near-expiry days from 1 to 365", () => {
    const days = 45;
    expect(portalNearExpiryQuerySchema.parse({ withinDays: String(days) }).withinDays).toBe(days);
    expect(portalNearExpiryQuerySchema.safeParse({ withinDays: "0" }).success).toBe(false);
    expect(portalNearExpiryQuerySchema.safeParse({ withinDays: "400" }).success).toBe(false);
  });

  it("defaults the forecast to two weeks and caps it at four", () => {
    expect(portalForecastQuerySchema.parse({}).days).toBe(PORTAL_FORECAST_DEFAULT_DAYS);
    expect(portalForecastQuerySchema.safeParse({ days: "29" }).success).toBe(false);
  });

  it("orders the claim list period", () => {
    expect(
      portalFunderClaimListQuerySchema.safeParse({ from: "2026-12-01", to: "2026-11-01" }).success,
    ).toBe(false);
    expect(portalFunderClaimListQuerySchema.parse({}).page).toBe(1);
  });
});
