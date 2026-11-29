import { describe, expect, it } from "vitest";
import {
  couponCodeSchema,
  createCouponBodySchema,
  createGovernmentPriceBodySchema,
  createPromotionBodySchema,
  normalizeCouponCode,
  promotionConfigSchema,
  promotionDefinitionSchema,
  promotionStatus,
  purchaseLimitBodySchema,
  setPriceTiersBodySchema,
  updatePromotionBodySchema,
} from "./promotions";

const ID = "01900000-0000-7000-8000-000000000001";
const VARIANT = "01900000-0000-7000-8000-000000000002";
const CATEGORY = "01900000-0000-7000-8000-000000000003";
const SUPPLIER = "01900000-0000-7000-8000-000000000004";

const base = {
  id: ID,
  name: "Winter soap offer",
  config: { type: "percent", percentBp: 1000 },
  startsAt: "2026-12-01T00:00:00+06:00",
  targets: [{ type: "variant", id: VARIANT }],
};

function issuesOf(input: unknown) {
  const result = createPromotionBodySchema.safeParse(input);
  return result.success ? [] : result.error.issues.map((issue) => issue.path.join("."));
}

describe("promotion definition", () => {
  it("fills defaults for an ordinary percentage offer", () => {
    const parsed = createPromotionBodySchema.parse(base);
    expect(parsed).toMatchObject({
      endsAt: null,
      schedule: null,
      priority: 0,
      branchIds: [],
      channels: [],
      appliesToAll: false,
      exclusions: [],
      eligibility: { memberOnly: false, customerGroupIds: [], tierIds: [] },
      couponOnly: false,
      tender: null,
      funding: { source: "shop", funderId: null, shareBp: 0 },
      isActive: true,
    });
  });

  it("accepts every promotion type", () => {
    const configs = [
      { type: "amount", amountPaisa: 500 },
      { type: "fixed_price", pricePaisa: 9900 },
      { type: "buy_x_get_y", buyQtyMilli: 2000, getQtyMilli: 1000 },
      { type: "multi_buy", qtyMilli: 3000, pricePaisa: 10_000 },
      {
        type: "mix_and_match",
        qtyMilli: 3000,
        reward: { kind: "cheapest_free", freeQtyMilli: 1000 },
      },
      { type: "mix_and_match", qtyMilli: 2000, reward: { kind: "percent", percentBp: 1500 } },
      { type: "mix_and_match", qtyMilli: 2000, reward: { kind: "set_price", pricePaisa: 9000 } },
    ];
    for (const config of configs) expect(issuesOf({ ...base, config }), config.type).toEqual([]);
    expect(
      issuesOf({
        ...base,
        targets: [],
        config: {
          type: "bundle_price",
          components: [
            { target: { type: "variant", id: VARIANT }, qtyMilli: 1000 },
            { target: { type: "category", id: CATEGORY }, qtyMilli: 2000 },
          ],
          pricePaisa: 25_000,
        },
      }),
    ).toEqual([]);
    expect(
      issuesOf({
        ...base,
        targets: [],
        config: {
          type: "bill_discount",
          tiers: [
            {
              minBillPaisa: 100_000,
              reward: { kind: "percent", percentBp: 500, maxDiscountPaisa: 10_000 },
            },
            {
              minBillPaisa: 200_000,
              reward: { kind: "free_item", variantId: VARIANT, qtyMilli: 1000 },
            },
          ],
        },
      }),
    ).toEqual([]);
  });

  it("needs targets for item promotions, and none for bundles", () => {
    expect(issuesOf({ ...base, targets: [] })).toEqual(["targets"]);
    expect(issuesOf({ ...base, targets: [], appliesToAll: true })).toEqual([]);
    expect(issuesOf({ ...base, appliesToAll: true })).toEqual(["targets"]);
    expect(
      issuesOf({
        ...base,
        config: {
          type: "bundle_price",
          components: [
            { target: { type: "variant", id: VARIANT }, qtyMilli: 1000 },
            { target: { type: "variant", id: CATEGORY }, qtyMilli: 1000 },
          ],
          pricePaisa: 100,
        },
      }),
    ).toEqual(["targets"]);
  });

  it("refuses inconsistent settings", () => {
    expect(issuesOf({ ...base, endsAt: "2026-11-30T00:00:00Z" })).toEqual(["endsAt"]);
    expect(issuesOf({ ...base, config: { type: "percent", percentBp: 0 } })).toEqual([
      "config.percentBp",
    ]);
    expect(issuesOf({ ...base, config: { type: "percent", percentBp: 10_001 } })).toEqual([
      "config.percentBp",
    ]);
    expect(issuesOf({ ...base, targets: [base.targets[0], base.targets[0]] })).toEqual(["targets"]);
    expect(
      issuesOf({
        ...base,
        config: {
          type: "mix_and_match",
          qtyMilli: 2000,
          reward: { kind: "cheapest_free", freeQtyMilli: 2000 },
        },
      }),
    ).toEqual(["config.reward.freeQtyMilli"]);
    expect(
      issuesOf({
        ...base,
        targets: [],
        config: {
          type: "bill_discount",
          tiers: [
            { minBillPaisa: 200_000, reward: { kind: "amount", amountPaisa: 100 } },
            { minBillPaisa: 100_000, reward: { kind: "amount", amountPaisa: 50 } },
          ],
        },
      }),
    ).toEqual(["config.tiers"]);
    expect(issuesOf({ ...base, limits: { maxUsesPerCustomer: 1 } })).toEqual([
      "eligibility.memberOnly",
    ]);
    expect(issuesOf({ ...base, eligibility: { customerGroupIds: [CATEGORY] } })).toEqual([
      "eligibility.memberOnly",
    ]);
    expect(
      issuesOf({ ...base, funding: { source: "supplier", funderId: null, shareBp: 5000 } }),
    ).toEqual(["funding.funderId"]);
    expect(issuesOf({ ...base, funding: { source: "supplier", funderId: SUPPLIER } })).toEqual([
      "funding.shareBp",
    ]);
  });

  it("validates happy hours and tender conditions", () => {
    expect(
      issuesOf({
        ...base,
        schedule: { daysOfWeek: [5, 6], windows: [{ from: "17:00", to: "19:00" }] },
      }),
    ).toEqual([]);
    expect(issuesOf({ ...base, schedule: { daysOfWeek: [8] } })).toEqual(["schedule.daysOfWeek.0"]);
    expect(
      issuesOf({
        ...base,
        schedule: { daysOfWeek: [1], windows: [{ from: "9:00", to: "10:00" }] },
      }),
    ).toEqual(["schedule.windows.0.from"]);
    expect(
      issuesOf({ ...base, tender: { methods: ["bkash"], campaignCodes: ["winter-26"] } }),
    ).toEqual([]);
    expect(
      issuesOf({ ...base, tender: { methods: ["bkash"], cardBinPrefixes: ["432112"] } }),
    ).toEqual(["tender.cardBinPrefixes"]);
    const parsed = createPromotionBodySchema.parse({
      ...base,
      tender: { methods: ["card"], cardBinPrefixes: ["432112"] },
    });
    expect(parsed.tender).toEqual({
      methods: ["card"],
      cardBinPrefixes: ["432112"],
      campaignCodes: [],
      minTenderPaisa: 0,
    });
  });

  it("checks merged updates with the same rules", () => {
    expect(updatePromotionBodySchema.safeParse({}).success).toBe(false);
    expect(updatePromotionBodySchema.safeParse({ priority: 3 }).success).toBe(true);
    const definition = {
      name: base.name,
      config: base.config,
      startsAt: base.startsAt,
      targets: [],
    };
    expect(promotionDefinitionSchema.safeParse(definition).success).toBe(false);
  });

  it("parses each config type on its own", () => {
    const parsed = promotionConfigSchema.parse({
      type: "buy_x_get_y",
      buyQtyMilli: 1000,
      getQtyMilli: 1000,
    });
    expect(parsed).toEqual({
      type: "buy_x_get_y",
      buyQtyMilli: 1000,
      getQtyMilli: 1000,
      rewardTargets: [],
      rewardPercentBp: 10_000,
      maxApplications: null,
      autoAddRewardVariantId: null,
    });
  });

  it("derives the status from dates and the active flag", () => {
    const promotion = {
      isActive: true,
      startsAt: "2026-12-01T00:00:00Z",
      endsAt: "2026-12-31T00:00:00Z",
    };
    expect(promotionStatus(promotion, "2026-11-30T00:00:00Z")).toBe("scheduled");
    expect(promotionStatus(promotion, "2026-12-10T00:00:00Z")).toBe("running");
    expect(promotionStatus(promotion, "2026-12-31T00:00:00Z")).toBe("ended");
    expect(promotionStatus({ ...promotion, isActive: false }, "2026-12-10T00:00:00Z")).toBe(
      "inactive",
    );
  });
});

describe("coupons, tiers, government prices and purchase limits", () => {
  it("upper-cases coupon codes and checks the validity window", () => {
    expect(couponCodeSchema.parse(" eid-26 ")).toBe("EID-26");
    expect(couponCodeSchema.safeParse("a!").success).toBe(false);
    expect(normalizeCouponCode(" save10 ")).toBe("SAVE10");
    const coupon = { id: ID, code: "eid26", promotionId: VARIANT };
    expect(createCouponBodySchema.parse(coupon)).toMatchObject({
      code: "EID26",
      minBillPaisa: 0,
      maxUses: null,
    });
    expect(
      createCouponBodySchema.safeParse({
        ...coupon,
        validFrom: "2026-12-10T00:00:00Z",
        validTo: "2026-12-01T00:00:00Z",
      }).success,
    ).toBe(false);
  });

  it("keeps quantity tiers ascending with prices that never rise", () => {
    expect(
      setPriceTiersBodySchema.safeParse({
        tiers: [
          { minQtyMilli: 6000, pricePaisa: 9000 },
          { minQtyMilli: 12_000, pricePaisa: 8500 },
        ],
      }).success,
    ).toBe(true);
    const bad = setPriceTiersBodySchema.safeParse({
      tiers: [
        { minQtyMilli: 6000, pricePaisa: 9000 },
        { minQtyMilli: 6000, pricePaisa: 9500 },
      ],
    });
    expect(bad.success ? [] : bad.error.issues.map((issue) => issue.path.join("."))).toEqual([
      "tiers.1.minQtyMilli",
      "tiers.1.pricePaisa",
    ]);
  });

  it("accepts government prices and purchase limits", () => {
    expect(
      createGovernmentPriceBodySchema.safeParse({
        id: ID,
        variantId: VARIANT,
        maxPricePaisa: 6500,
        effectiveFrom: "2026-12-01",
        reference: "Ministry of Commerce order 12/2026",
      }).success,
    ).toBe(true);
    expect(purchaseLimitBodySchema.parse({ limitMilli: 5000 })).toEqual({
      limitMilli: 5000,
      period: "day",
      reason: null,
    });
    expect(
      purchaseLimitBodySchema.parse({ limitMilli: null, period: "bill" }).limitMilli,
    ).toBeNull();
  });
});
