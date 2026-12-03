import { describe, expect, it } from "vitest";
import { showsImagesOnline, tobaccoSaleBlock } from "./catalog";

describe("tobacco rules (CAT-21)", () => {
  const pack = {
    restrictedClass: "tobacco" as const,
    saleType: "piece" as const,
    contentCount: 20,
  };

  it("sells packs, not single sticks, and nothing near a school, hospital or playground", () => {
    expect(tobaccoSaleBlock(pack, null)).toBeNull();
    expect(tobaccoSaleBlock({ ...pack, contentCount: 1 }, null)).toMatch(/Single sticks/);
    expect(tobaccoSaleBlock({ ...pack, contentCount: null }, null)).toMatch(/Single sticks/);
    expect(tobaccoSaleBlock({ ...pack, saleType: "weight", contentCount: null }, null)).toBeNull();
    expect(tobaccoSaleBlock(pack, "school")).toMatch(/near a school/);
    expect(
      tobaccoSaleBlock({ restrictedClass: null, saleType: "piece", contentCount: null }, "school"),
    ).toBeNull();
  });

  it("needs packs of 10 by default, editable (D-159, Q-CAT21)", () => {
    expect(tobaccoSaleBlock({ ...pack, contentCount: 5 }, null)).toMatch(/at least 10/);
    expect(tobaccoSaleBlock({ ...pack, contentCount: 10 }, null)).toBeNull();
    expect(tobaccoSaleBlock({ ...pack, contentCount: 5 }, null, 5)).toBeNull();
    // Never below 2: a single stick is always refused.
    expect(tobaccoSaleBlock({ ...pack, contentCount: 1 }, null, 1)).toMatch(/Single sticks/);
  });

  it("hides tobacco pictures online", () => {
    expect(showsImagesOnline("tobacco")).toBe(false);
    expect(showsImagesOnline("infant_formula")).toBe(true);
    expect(showsImagesOnline(null)).toBe(true);
  });
});
