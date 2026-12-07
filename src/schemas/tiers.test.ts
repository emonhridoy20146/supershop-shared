import { describe, expect, it } from "vitest";
import { evaluateTier, tierBodySchema } from "./tiers";

const silver = { id: "s", rank: 1, minSpendPaisa: 1_000_000, isActive: true };
const gold = { id: "g", rank: 2, minSpendPaisa: 5_000_000, isActive: true };
const tiers = [silver, gold];

describe("evaluateTier (MKT-01, D-168)", () => {
  it("gives the best tier the spend reaches", () => {
    expect(evaluateTier(tiers, 6_000_000, null, "2026-12-07", 12)).toEqual({
      tierId: "g",
      validUntil: "2027-12-07",
      change: "upgrade",
    });
    expect(evaluateTier(tiers, 999_999, null, "2026-12-07", 12).tierId).toBeNull();
  });

  it("upgrades at once, renews the same tier and keeps a higher tier until it runs out", () => {
    const current = { tierId: "s", validUntil: "2027-03-01" };
    expect(evaluateTier(tiers, 5_000_000, current, "2026-12-07", 12).change).toBe("upgrade");
    expect(evaluateTier(tiers, 1_000_000, current, "2026-12-07", 12)).toEqual({
      tierId: "s",
      validUntil: "2027-12-07",
      change: "renewal",
    });
    const goldHeld = { tierId: "g", validUntil: "2027-03-01" };
    expect(evaluateTier(tiers, 1_000_000, goldHeld, "2026-12-07", 12)).toEqual({
      tierId: "g",
      validUntil: "2027-03-01",
      change: null,
    });
    expect(evaluateTier(tiers, 1_000_000, goldHeld, "2027-03-02", 12)).toEqual({
      tierId: "s",
      validUntil: "2028-03-02",
      change: "downgrade",
    });
    expect(evaluateTier(tiers, 0, goldHeld, "2027-03-02", 12)).toEqual({
      tierId: null,
      validUntil: null,
      change: "downgrade",
    });
  });

  it("leaves a closed tier at once", () => {
    const closed = [silver, { ...gold, isActive: false }];
    expect(
      evaluateTier(closed, 9_000_000, { tierId: "g", validUntil: "2027-12-01" }, "2026-12-07", 12),
    ).toEqual({
      tierId: "s",
      validUntil: "2027-12-07",
      change: "tier_closed",
    });
  });

  it("checks tier bodies", () => {
    expect(
      tierBodySchema.safeParse({ name: "Gold", rank: 2, minSpendPaisa: 1, earnMultiplierBp: 9_000 })
        .success,
    ).toBe(false);
    expect(tierBodySchema.parse({ name: "Gold", rank: 2, minSpendPaisa: 1 }).earnMultiplierBp).toBe(
      10_000,
    );
  });
});
