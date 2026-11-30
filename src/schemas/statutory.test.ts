import { describe, expect, it } from "vitest";
import { STATUTORY_DEFINITIONS, statutoryValueOn, statutoryValueSchema } from "./statutory";

describe("statutory parameters (ORG-14)", () => {
  it("takes the latest value effective on the date, else the default", () => {
    const entries = [
      { effectiveFrom: "2025-07-01", value: 1000 },
      { effectiveFrom: "2026-07-01", value: 1200 },
    ];
    expect(statutoryValueOn("vat.standardRateBp", "2025-06-30", entries)).toBe(
      STATUTORY_DEFINITIONS["vat.standardRateBp"].defaultValue,
    );
    expect(statutoryValueOn("vat.standardRateBp", "2025-07-01", entries)).toBe(1000);
    expect(statutoryValueOn("vat.standardRateBp", "2026-11-30", entries)).toBe(1200);
  });

  it("checks values by kind", () => {
    expect(statutoryValueSchema("day_of_month").safeParse(29).success).toBe(false);
    expect(statutoryValueSchema("rate_bp").safeParse(1500).success).toBe(true);
    expect(statutoryValueSchema("paisa").safeParse(-1).success).toBe(false);
  });
});
