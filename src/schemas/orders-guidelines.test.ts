import { describe, expect, it } from "vitest";
import { commerceDeadlines, maxAdvanceNotReadyPaisa } from "./orders";

describe("digital commerce guideline helpers (ONL-33)", () => {
  it("caps an advance for goods not ready, rounding down", () => {
    expect(maxAdvanceNotReadyPaisa(100_000, 1_000)).toBe(10_000);
    expect(maxAdvanceNotReadyPaisa(99_999, 1_000)).toBe(9_999);
    expect(maxAdvanceNotReadyPaisa(50_000, 0)).toBe(0);
    expect(maxAdvanceNotReadyPaisa(50_000, 20_000)).toBe(50_000);
    expect(maxAdvanceNotReadyPaisa(0, 1_000)).toBe(0);
  });
  it("sets the handover and delivery deadlines from the time placed", () => {
    const placed = new Date("2026-12-02T10:00:00Z");
    const { handoverBy, deliverBy } = commerceDeadlines(placed, {
      handoverHours: 48,
      deliveryDays: 5,
    });
    expect(handoverBy.toISOString()).toBe("2026-12-04T10:00:00.000Z");
    expect(deliverBy.toISOString()).toBe("2026-12-07T10:00:00.000Z");
  });
});
