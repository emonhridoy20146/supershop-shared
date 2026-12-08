import { describe, expect, it } from "vitest";
import { discountAllowedByFunderCap } from "./promotions";
import { createPromotionFunderBodySchema, funderForCardBin } from "./promotion-funders";

const ID = "01a252dd-6617-7529-9cca-80290e7a7376";

describe("promotion funders (PRC-15, PRC-16, D-191)", () => {
  it("ties BINs and reward points to banks only", () => {
    const bank = { id: ID, code: "EBL", name: "Eastern Bank", kind: "bank" };
    expect(
      createPromotionFunderBodySchema.safeParse({
        ...bank,
        cardBinPrefixes: ["432156"],
        acceptsRewardPoints: true,
      }).success,
    ).toBe(true);
    expect(
      createPromotionFunderBodySchema.safeParse({ ...bank, acceptsRewardPoints: true }).success,
    ).toBe(false);
    expect(
      createPromotionFunderBodySchema.safeParse({
        ...bank,
        kind: "mfs",
        cardBinPrefixes: ["432156"],
      }).success,
    ).toBe(false);
  });

  it("finds the bank by the longest matching BIN prefix", () => {
    const funders = [
      { id: "a", kind: "bank", cardBinPrefixes: ["4321"] },
      { id: "b", kind: "bank", cardBinPrefixes: ["432156"] },
      { id: "c", kind: "mfs", cardBinPrefixes: [] },
    ] as const;
    expect(funderForCardBin(funders, "43215678")?.id).toBe("b");
    expect(funderForCardBin(funders, "43219999")?.id).toBe("a");
    expect(funderForCardBin(funders, "51234567")).toBeNull();
  });

  it("turns what is left of a funder cap into the discount it still allows", () => {
    // 50 % funded, ৳100 left of the cap → ৳200 of discount.
    expect(discountAllowedByFunderCap(10_000, 5_000)).toBe(20_000);
    // 30 %: rounds down so the funder never pays more than the cap.
    expect(discountAllowedByFunderCap(100, 3_000)).toBe(333);
    expect(discountAllowedByFunderCap(0, 5_000)).toBe(0);
  });
});
