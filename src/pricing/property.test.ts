/**
 * Property tests of the pricing engine on seeded random carts (no property-testing library is on
 * the dependency allow-list, so a small seeded generator stands in). A failure prints its seed;
 * rerun that seed alone to reproduce it.
 */
import { describe, expect, it } from "vitest";
import { vatFromInclusive, paisa } from "../money";
import { promotionConfigSchema, type PromotionConfigInput } from "../schemas/promotions";
import { priceCart } from "./engine";
import { BRANCH } from "./test-fixtures";
import type {
  CartLine,
  CartPayment,
  PricingCart,
  PricingCoupon,
  PricingCustomer,
  PricingItem,
  PricingPromotion,
  PricingResult,
  PricingRules,
  PricingSnapshot,
} from "./types";

/** mulberry32: small, fast, good enough to explore carts. */
function rng(seed: number) {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
  const int = (min: number, max: number) => min + Math.floor(next() * (max - min + 1));
  const pick = <T>(values: readonly T[]): T => values[int(0, values.length - 1)] as T;
  const chance = (p: number) => next() < p;
  return { int, pick, chance };
}
type Rng = ReturnType<typeof rng>;

const uuid = (prefix: number, n: number) =>
  `0190${prefix.toString(16).padStart(4, "0")}-0000-7000-8000-${n.toString(16).padStart(12, "0")}`;
const CATEGORIES = [1, 2, 3, 4].map((n) => uuid(0xca7, n));
const BRANDS = [1, 2, 3].map((n) => uuid(0xb4a, n));
const GROUPS = [1, 2].map((n) => uuid(0x6a0, n));

function makeItems(r: Rng): PricingItem[] {
  return Array.from({ length: r.int(1, 25) }, (_, n) => {
    const price = r.int(1, 60_000);
    const mrp = r.chance(0.5) ? price + r.int(0, 5000) : null;
    return {
      variantId: uuid(0x7a1, n + 1),
      productId: uuid(0x9d0, r.chance(0.8) ? n + 1 : 1),
      sku: `SKU${n}`,
      name: `Item ${n}`,
      categoryIds: r.chance(0.8) ? [r.pick(CATEGORIES)] : [],
      brandId: r.chance(0.6) ? r.pick(BRANDS) : null,
      saleType: r.chance(0.75) ? "piece" : "weight",
      status: "active",
      vatRateBp: r.pick([0, 500, 750, 1000, 1500]),
      vatExempt: r.chance(0.05),
      basePricePaisa: price,
      zonePricePaisa: r.chance(0.1) ? Math.max(0, price - r.int(0, 500)) : null,
      branchPricePaisa: r.chance(0.15) ? Math.max(0, price - r.int(0, 1000)) : null,
      mrpPaisa: mrp,
      tiers: r.chance(0.2)
        ? [{ minQtyMilli: 3000, pricePaisa: Math.max(1, price - r.int(1, 2000)) }]
        : [],
      groupPrices: r.chance(0.1)
        ? [{ groupId: r.pick(GROUPS), pricePaisa: Math.max(1, price - 300) }]
        : [],
      promotionExcluded: r.chance(0.1),
      discountRestricted: r.chance(0.05),
      pointsExcluded: r.chance(0.1),
      batches: [
        {
          batchId: uuid(0xba7, n + 1),
          expiryDate: null,
          mrpPaisa: mrp === null ? null : Math.max(1, mrp - r.int(0, 3000)),
          markdownPricePaisa: r.chance(0.2) ? r.int(1, price) : null,
        },
      ],
    } satisfies PricingItem;
  });
}

function target(r: Rng, items: readonly PricingItem[]) {
  const roll = r.int(0, 3);
  if (roll === 0) return { type: "category" as const, id: r.pick(CATEGORIES) };
  if (roll === 1) return { type: "brand" as const, id: r.pick(BRANDS) };
  if (roll === 2) return { type: "product" as const, id: r.pick(items).productId };
  return { type: "variant" as const, id: r.pick(items).variantId };
}

function makeConfig(r: Rng, items: readonly PricingItem[]): PromotionConfigInput {
  const qty = () => r.int(1, 4) * 1000;
  switch (r.int(0, 8)) {
    case 0:
      return { type: "percent", percentBp: r.int(1, 10_000) };
    case 1:
      return { type: "amount", amountPaisa: r.int(1, 5000) };
    case 2:
      return { type: "fixed_price", pricePaisa: r.int(0, 30_000) };
    case 3:
      return {
        type: "buy_x_get_y",
        buyQtyMilli: qty(),
        getQtyMilli: qty(),
        rewardTargets: r.chance(0.4) ? [target(r, items)] : [],
        rewardPercentBp: r.pick([10_000, 5000, r.int(1, 10_000)]),
        maxApplications: r.chance(0.3) ? r.int(1, 3) : null,
        autoAddRewardVariantId: r.chance(0.3) ? r.pick(items).variantId : null,
      };
    case 4:
      return { type: "multi_buy", qtyMilli: qty() + 1000, pricePaisa: r.int(1, 80_000) };
    case 5:
      return {
        type: "mix_and_match",
        qtyMilli: 3000,
        reward: r.pick([
          { kind: "cheapest_free" as const, freeQtyMilli: r.int(1, 2) * 1000 },
          { kind: "percent" as const, percentBp: r.int(1, 10_000) },
          { kind: "set_price" as const, pricePaisa: r.int(1, 60_000) },
        ]),
      };
    case 6:
      return {
        type: "bundle_price",
        components: [
          { target: target(r, items), qtyMilli: qty() },
          { target: target(r, items), qtyMilli: qty() },
        ],
        pricePaisa: r.int(1, 100_000),
      };
    default:
      return {
        type: "bill_discount",
        tiers: [
          {
            minBillPaisa: r.int(0, 50_000),
            reward: r.pick([
              {
                kind: "percent" as const,
                percentBp: r.int(1, 3000),
                maxDiscountPaisa: r.chance(0.5) ? r.int(1, 10_000) : null,
              },
              { kind: "amount" as const, amountPaisa: r.int(1, 20_000) },
              { kind: "free_item" as const, variantId: r.pick(items).variantId, qtyMilli: 1000 },
            ]),
          },
        ],
        stackable: r.chance(0.4),
      };
  }
}

function makePromotions(r: Rng, items: readonly PricingItem[]): PricingPromotion[] {
  return Array.from({ length: r.int(0, 14) }, (_, n) => {
    const config = promotionConfigSchema.parse(makeConfig(r, items));
    const all = config.type !== "bundle_price" && r.chance(0.15);
    return {
      id: uuid(0x960, n + 1),
      name: `Promotion ${n}`,
      config,
      startsAt: "2026-01-01T00:00:00.000Z",
      endsAt: r.chance(0.3)
        ? r.pick(["2026-12-01T00:00:00.000Z", "2027-06-01T00:00:00.000Z"])
        : null,
      schedule: r.chance(0.15)
        ? { daysOfWeek: [r.int(1, 7)], windows: [{ from: "10:00", to: "14:00" }] }
        : null,
      priority: r.int(0, 3),
      branchIds: r.chance(0.1) ? [uuid(1, 99)] : [],
      channels: [],
      appliesToAll: all,
      targets:
        config.type === "bundle_price" || all
          ? []
          : [target(r, items), target(r, items)].filter(
              (t, i, list) => list.findIndex((o) => o.type === t.type && o.id === t.id) === i,
            ),
      exclusions: r.chance(0.2) ? [target(r, items)] : [],
      eligibility: { memberOnly: r.chance(0.15), customerGroupIds: [], tierIds: [] },
      couponOnly: r.chance(0.15),
      tender: r.chance(0.1)
        ? ({
            methods: ["bkash"],
            cardBinPrefixes: [],
            campaignCodes: [],
            minTenderPaisa: 0,
          } as never)
        : null,
      maxDiscountPerBillPaisa: r.chance(0.2) ? r.int(0, 20_000) : null,
      remainingBudgetPaisa: r.chance(0.1) ? r.int(0, 20_000) : null,
      funding: r.chance(0.2)
        ? { source: "supplier", funderId: uuid(0x5a9, 1), shareBp: r.int(1, 10_000) }
        : null,
    };
  });
}

interface Case {
  readonly cart: PricingCart;
  readonly snapshot: PricingSnapshot;
  readonly rules: PricingRules;
}

function makeCase(seed: number, size?: number): Case {
  const r = rng(seed);
  const items = makeItems(r);
  const promotions = makePromotions(r, items);
  const coupons: PricingCoupon[] = promotions
    .filter((p) => p.couponOnly)
    .map((p, n) => ({ code: `CODE${n}`, promotionId: p.id, minBillPaisa: r.pick([0, 0, 20_000]) }));
  const customer: PricingCustomer | null = r.chance(0.5)
    ? {
        id: uuid(0xc05, 1),
        groupId: r.chance(0.5) ? r.pick(GROUPS) : null,
        groupDiscountBp: r.chance(0.3) ? r.int(1, 1000) : null,
        pointsBalance: r.int(0, 500),
        creditAvailablePaisa: r.chance(0.5) ? r.int(0, 100_000) : null,
        earnMultiplierBp: r.pick([10_000, 15_000]),
      }
    : null;
  const lines: CartLine[] = Array.from({ length: size ?? r.int(1, 30) }, (_, n) => {
    const chosen = r.pick(items);
    const qtyMilli = chosen.saleType === "piece" ? r.int(1, 6) * 1000 : r.int(1, 5000);
    const extra: Partial<CartLine> = {};
    const roll = r.int(0, 19);
    if (roll === 0)
      Object.assign(extra, { manualDiscount: { kind: "percent", percentBp: r.int(0, 3000) } });
    if (roll === 1)
      Object.assign(extra, { manualDiscount: { kind: "amount", amountPaisa: r.int(0, 3000) } });
    if (roll === 2)
      Object.assign(extra, { priceOverride: { pricePaisa: r.int(0, 20_000), approvalId: "ok" } });
    if (roll === 3) Object.assign(extra, { batchId: chosen.batches?.[0]?.batchId ?? null });
    if (roll === 4 && chosen.saleType === "weight")
      Object.assign(extra, { labelPricePaisa: r.int(1, 30_000) });
    return { id: uuid(0x11e, n + 1), variantId: chosen.variantId, qtyMilli, ...extra };
  });
  const payments: CartPayment[] = [];
  const payRoll = r.int(0, 5);
  if (payRoll === 1) payments.push({ method: "cash", amountPaisa: r.int(1, 500_000) });
  if (payRoll === 2)
    payments.push(
      { method: "card", amountPaisa: r.int(1, 200_000) },
      { method: "cash", amountPaisa: r.int(1, 300_000) },
    );
  if (payRoll === 3) payments.push({ method: "bkash", amountPaisa: r.int(1, 300_000) });
  if (payRoll === 4)
    payments.push(
      { method: "points", points: r.int(1, 30) * 10 },
      { method: "cash", amountPaisa: r.int(1, 300_000) },
    );
  if (payRoll === 5) payments.push({ method: "credit", amountPaisa: r.int(1, 100_000) });
  const cart: PricingCart = {
    branchId: BRANCH,
    channel: r.chance(0.8) ? "pos" : "online",
    at: r.pick([
      "2026-12-01T06:00:00.000Z",
      "2026-11-28T15:00:00.000Z",
      "2027-01-15T04:30:00.000Z",
    ]),
    customerId: customer?.id ?? null,
    lines,
    charges: r.chance(0.15)
      ? [
          {
            id: uuid(0xc4a, 1),
            type: "delivery",
            name: "Delivery",
            amountPaisa: r.int(0, 10_000),
            vatRateBp: 1500,
          },
        ]
      : [],
    couponCodes:
      coupons.length > 0 && r.chance(0.6) ? [r.pick(coupons).code.toLowerCase(), "NOPE"] : [],
    billDiscount: r.chance(0.15)
      ? r.pick([
          { kind: "percent" as const, percentBp: r.int(0, 2000) },
          { kind: "amount" as const, amountPaisa: r.int(0, 5000) },
        ])
      : null,
    payments,
  };
  return {
    cart,
    snapshot: { items, promotions, coupons, customer },
    rules: {
      vatRegistered: r.chance(0.8),
      cashRoundingStepPaisa: r.pick([1, 50, 100, 500, 1000]),
      discountLimits: { lineBp: r.int(0, 2000), billBp: r.int(0, 1000) },
      loyalty: r.chance(0.8)
        ? {
            earnUnitPaisa: 10_000,
            pointsPerUnit: r.int(1, 3),
            redeemValuePaisa: r.pick([100, 50]),
            minRedeemPoints: 10,
          }
        : null,
    },
  };
}

function checkInvariants(test: Case, result: PricingResult): void {
  const { totals, lines, charges } = result;
  const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
  const items = new Map(test.snapshot.items.map((item) => [item.variantId, item]));

  // Lines always add up to the totals.
  expect(sum(lines.map((l) => l.grossPaisa))).toBe(totals.subtotalPaisa);
  expect(sum(lines.map((l) => l.lineDiscountPaisa))).toBe(totals.lineDiscountPaisa);
  expect(sum(lines.map((l) => l.billDiscountPaisa))).toBe(totals.billDiscountPaisa);
  expect(sum(lines.map((l) => l.netPaisa)) + totals.chargesPaisa).toBe(totals.netPaisa);
  expect(totals.subtotalPaisa - totals.discountPaisa + totals.chargesPaisa).toBe(totals.netPaisa);
  expect(sum(lines.map((l) => l.vatPaisa)) + sum(charges.map((c) => c.vatPaisa))).toBe(
    totals.vatPaisa,
  );
  expect(totals.netPaisa + totals.roundingPaisa).toBe(totals.totalPaisa);
  expect(sum(result.billDiscounts.map((d) => d.amountPaisa))).toBe(totals.billDiscountPaisa);
  expect(sum(result.vatSummary.map((row) => row.vatPaisa))).toBe(totals.vatPaisa);
  expect(sum(result.vatSummary.map((row) => row.grossPaisa))).toBe(totals.netPaisa);

  // Nothing negative; discounts never exceed what they discount; VAT is inside the net.
  for (const l of lines) {
    for (const value of [
      l.grossPaisa,
      l.lineDiscountPaisa,
      l.lineTotalPaisa,
      l.billDiscountPaisa,
      l.netPaisa,
      l.vatPaisa,
      l.pointsEligiblePaisa,
    ]) {
      expect(Number.isSafeInteger(value)).toBe(true);
      expect(value).toBeGreaterThanOrEqual(0);
    }
    expect(l.lineDiscountPaisa).toBeLessThanOrEqual(l.grossPaisa);
    expect(l.billDiscountPaisa).toBeLessThanOrEqual(l.lineTotalPaisa);
    expect(l.vatPaisa).toBe(vatFromInclusive(paisa(l.netPaisa), l.vatRateBp));
    expect(l.pointsEligiblePaisa).toBeLessThanOrEqual(l.netPaisa);
    const item = items.get(l.variantId);
    if (item?.discountRestricted) {
      expect(l.lineDiscountPaisa + l.billDiscountPaisa).toBe(0);
      expect(["base", "zone", "branch", "mrp_cap", "override", "label"]).toContain(l.priceSource);
    }
    if (item?.promotionExcluded) {
      expect(l.isReward).toBe(false);
      expect(["promotion", "coupon", "member"]).not.toContain(l.lineDiscountKind);
    }
    if (l.mrpPaisa !== null && l.priceSource !== "override") {
      expect(l.unitPricePaisa).toBeLessThanOrEqual(l.mrpPaisa);
    }
    if (!test.rules.vatRegistered) expect(l.vatPaisa).toBe(0);
  }

  // Every scanned unit is on exactly one output line.
  for (const input of test.cart.lines) {
    const out = lines.filter((l) => l.sourceLineId === input.id);
    if (out.length > 0) expect(sum(out.map((l) => l.qtyMilli))).toBe(input.qtyMilli);
  }
  expect(new Set(lines.map((l) => l.lineId)).size).toBe(lines.length);

  // Applied promotions account for every promotional discount.
  const promotional = lines
    .filter((l) => l.promotionId !== null)
    .reduce((s, l) => s + l.lineDiscountPaisa, 0);
  const billPromotional = result.billDiscounts
    .filter((d) => d.kind !== "manual")
    .reduce((s, d) => s + d.amountPaisa, 0);
  expect(sum(result.promotions.map((p) => p.discountPaisa))).toBe(promotional + billPromotional);
  for (const p of result.promotions) {
    expect(p.fundedPaisa).toBeLessThanOrEqual(p.discountPaisa);
    const promotion = test.snapshot.promotions.find((candidate) => candidate.id === p.promotionId);
    const caps = [promotion?.maxDiscountPerBillPaisa, promotion?.remainingBudgetPaisa].filter(
      (c) => c != null,
    );
    for (const cap of caps) expect(p.discountPaisa).toBeLessThanOrEqual(cap as number);
  }

  // Cash rounding only with cash, never more than half a step.
  const hasCash = (test.cart.payments ?? []).some((payment) => payment.method === "cash");
  if (!hasCash) expect(totals.roundingPaisa).toBe(0);
  expect(Math.abs(totals.roundingPaisa) * 2).toBeLessThanOrEqual(test.rules.cashRoundingStepPaisa);
  expect(totals.totalPaisa).toBeGreaterThanOrEqual(0);
  expect(totals.paidPaisa).toBe(sum(result.payments.map((p) => p.amountPaisa)));
  expect(totals.changePaisa).toBe(Math.max(0, totals.paidPaisa - totals.totalPaisa));
  expect(totals.balanceDuePaisa).toBe(Math.max(0, totals.totalPaisa - totals.paidPaisa));
  expect(result.savings.totalPaisa).toBeGreaterThanOrEqual(0);
  expect(result.status.canComplete).toBe(
    !result.status.blocked && !result.status.needsApproval && result.status.fullyPaid,
  );
}

const SEEDS = Array.from({ length: 400 }, (_, n) => n + 1);

describe("pricing engine properties (seeded random carts)", { timeout: 60_000 }, () => {
  it("keeps every invariant on 400 random carts", () => {
    for (const seed of SEEDS) {
      const test = makeCase(seed);
      try {
        checkInvariants(test, priceCart(test.cart, test.snapshot, test.rules));
      } catch (error) {
        throw new Error(`seed ${seed}: ${(error as Error).message}`, { cause: error });
      }
    }
  });

  it("is deterministic: same input, shuffled promotions and items give the same result and hash", () => {
    for (const seed of SEEDS.slice(0, 150)) {
      const test = makeCase(seed);
      const first = priceCart(test.cart, test.snapshot, test.rules);
      const again = priceCart(test.cart, test.snapshot, test.rules);
      const shuffled = priceCart(
        test.cart,
        {
          ...test.snapshot,
          items: [...test.snapshot.items].reverse(),
          promotions: [...test.snapshot.promotions].reverse(),
          coupons: [...(test.snapshot.coupons ?? [])].reverse(),
        },
        test.rules,
      );
      expect(again, `seed ${seed}`).toEqual(first);
      expect(shuffled, `seed ${seed}`).toEqual(first);
      expect(first.pricingHash).toMatch(/^[0-9a-f]{64}$/);
    }
  });

  it("prices a 100-line cart with many promotions quickly", () => {
    const test = makeCase(4242, 100);
    const extra = makePromotions(rng(7), test.snapshot.items).map((p, n) => ({
      ...p,
      id: uuid(0xeee, n + 1),
    }));
    const heavy = {
      ...test.snapshot,
      promotions: [
        ...test.snapshot.promotions,
        ...extra,
        ...extra.map((p, n) => ({ ...p, id: uuid(0xfff, n + 1) })),
      ],
    };
    priceCart(test.cart, heavy, test.rules); // warm-up
    const runs = 10;
    const started = Date.now();
    for (let n = 0; n < runs; n += 1)
      checkInvariants({ ...test, snapshot: heavy }, priceCart(test.cart, heavy, test.rules));
    const perCart = (Date.now() - started) / runs;
    // About 20 ms on a development machine, invariant checks included; the bound only catches a blow-up.
    expect(perCart).toBeLessThan(100);
  });
});
