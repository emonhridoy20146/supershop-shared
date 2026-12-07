import { describe, expect, it } from "vitest";
import { createSegmentBodySchema, segmentCouponsBodySchema, segmentRulesSchema } from "./segments";

const ID = "01900000-0000-7000-8000-000000000001";

describe("segment rules (MKT-02)", () => {
  it("parses each condition with its defaults", () => {
    const rules = segmentRulesSchema.parse({
      conditions: [
        { type: "last_visit", within: false, days: 90 },
        { type: "rfm", recency: [4, 5] },
        { type: "category_affinity", categoryIds: [ID], days: 30 },
        { type: "tier", includeNone: true },
      ],
    });
    expect(rules.match).toBe("all");
    expect(rules.conditions[1]).toEqual({
      type: "rfm",
      recency: [4, 5],
      frequency: [1, 5],
      monetary: [1, 5],
    });
    expect(rules.conditions[2]).toMatchObject({ minSpendPaisa: 0 });
  });

  it("refuses empty ranges, reversed scores and a dynamic segment without rules", () => {
    expect(
      segmentRulesSchema.safeParse({ conditions: [{ type: "spend", days: 30 }] }).success,
    ).toBe(false);
    expect(
      segmentRulesSchema.safeParse({ conditions: [{ type: "rfm", recency: [5, 1] }] }).success,
    ).toBe(false);
    expect(createSegmentBodySchema.safeParse({ id: ID, name: "Everyone" }).success).toBe(false);
    expect(
      createSegmentBodySchema.safeParse({ id: ID, name: "Hand-picked", isDynamic: false }).success,
    ).toBe(true);
  });

  it("checks a coupon batch's window", () => {
    const base = { batchId: ID, promotionId: ID, prefix: "eid", validTo: "2027-01-01T00:00:00Z" };
    expect(segmentCouponsBodySchema.parse(base)).toMatchObject({
      prefix: "EID",
      maxUsesPerCoupon: 1,
    });
    expect(
      segmentCouponsBodySchema.safeParse({ ...base, validFrom: "2027-02-01T00:00:00Z" }).success,
    ).toBe(false);
  });
});
