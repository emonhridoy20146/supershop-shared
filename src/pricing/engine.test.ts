import { describe, expect, it } from "vitest";
import { priceCart } from "./engine";
import { AT, cart, item, line, promotion, RULES, snapshot, variantTarget } from "./test-fixtures";
import type { PricingCustomer, PricingResult } from "./types";

const A = item({ sku: "A", basePricePaisa: 10_000, vatRateBp: 1500 });
const B = item({ sku: "B", basePricePaisa: 5_250, vatRateBp: 500, saleType: "weight" });

function codes(result: PricingResult) {
  return result.issues.map((entry) => entry.code);
}

function expectBalanced(result: PricingResult) {
  const { totals, lines } = result;
  const sum = (pick: (l: (typeof lines)[number]) => number) =>
    lines.reduce((s, l) => s + pick(l), 0);
  expect(sum((l) => l.grossPaisa)).toBe(totals.subtotalPaisa);
  expect(sum((l) => l.netPaisa) + totals.chargesPaisa).toBe(totals.netPaisa);
  expect(totals.subtotalPaisa - totals.discountPaisa + totals.chargesPaisa).toBe(totals.netPaisa);
  expect(totals.netPaisa + totals.roundingPaisa).toBe(totals.totalPaisa);
  for (const l of lines) {
    expect(l.lineTotalPaisa).toBe(l.grossPaisa - l.lineDiscountPaisa);
    expect(l.netPaisa).toBe(l.lineTotalPaisa - l.billDiscountPaisa);
    expect(l.netPaisa).toBeGreaterThanOrEqual(0);
  }
}

describe("totals, VAT and cash rounding (docs/07 §3–§5)", () => {
  it("extracts VAT per line from the inclusive net and sums it for the bill", () => {
    const result = priceCart(
      cart([line(A.variantId, 2000), line(B.variantId, 1500)], {
        payments: [{ method: "cash", amountPaisa: 30_000 }],
      }),
      snapshot([A, B]),
      RULES,
    );
    const [a, b] = result.lines;
    expect(a?.grossPaisa).toBe(20_000);
    expect(a?.vatPaisa).toBe(2609); // 20000 × 15 / 115 = 2608.70
    expect(b?.grossPaisa).toBe(7875); // ৳52.50 × 1.5 kg
    expect(b?.vatPaisa).toBe(375);
    expect(result.totals).toMatchObject({
      subtotalPaisa: 27_875,
      netPaisa: 27_875,
      vatPaisa: 2984,
      roundingPaisa: 25,
      totalPaisa: 27_900,
      paidPaisa: 30_000,
      changePaisa: 2100,
      balanceDuePaisa: 0,
    });
    expect(result.vatSummary).toEqual([
      { vatRateBp: 500, vatExempt: false, grossPaisa: 7875, vatPaisa: 375 },
      { vatRateBp: 1500, vatExempt: false, grossPaisa: 20_000, vatPaisa: 2609 },
    ]);
    expect(result.status).toEqual({
      blocked: false,
      needsApproval: false,
      fullyPaid: true,
      canComplete: true,
    });
    expectBalanced(result);
  });

  it("rounds only when part of the bill is paid in cash", () => {
    const base = cart([line(B.variantId, 1500)]);
    const card = priceCart(
      { ...base, payments: [{ method: "card", amountPaisa: 7875 }] },
      snapshot([B]),
      RULES,
    );
    expect(card.totals.roundingPaisa).toBe(0);
    expect(card.totals.totalPaisa).toBe(7875);
    expect(card.totals.cashTotalPaisa).toBe(7900);
    const split = priceCart(
      {
        ...base,
        payments: [
          { method: "card", amountPaisa: 5000 },
          { method: "cash", amountPaisa: 3000 },
        ],
      },
      snapshot([B]),
      RULES,
    );
    expect(split.totals.roundingPaisa).toBe(25);
    expect(split.totals.changePaisa).toBe(100);
    const down = priceCart(
      cart([line(B.variantId, 1000)], { payments: [{ method: "cash", amountPaisa: 5300 }] }),
      snapshot([B]),
      { ...RULES, cashRoundingStepPaisa: 50 },
    );
    expect(down.totals.roundingPaisa).toBe(0); // 52.50 is already on the 50-paisa step
  });

  it("shows no VAT when the business is not VAT-registered", () => {
    const result = priceCart(cart([line(A.variantId, 1000)]), snapshot([A]), {
      ...RULES,
      vatRegistered: false,
    });
    expect(result.lines[0]).toMatchObject({ vatRateBp: 0, vatPaisa: 0 });
    expect(result.totals.vatPaisa).toBe(0);
  });

  it("keeps VAT-exempt items apart from 0% items (VAT-17)", () => {
    const exempt = item({ sku: "EX", vatRateBp: 1500, vatExempt: true });
    const result = priceCart(cart([line(exempt.variantId, 1000)]), snapshot([exempt]), RULES);
    expect(result.lines[0]).toMatchObject({ vatRateBp: 0, vatExempt: true, vatPaisa: 0 });
    expect(result.vatSummary[0]).toMatchObject({ vatExempt: true });
  });

  it("adds a delivery charge as its own VAT line, never discounted (VAT-22)", () => {
    const result = priceCart(
      cart([line(A.variantId, 1000)], {
        charges: [
          { id: "c1", type: "delivery", name: "Home delivery", amountPaisa: 5000, vatRateBp: 1500 },
        ],
        billDiscount: { kind: "percent", percentBp: 500 },
      }),
      snapshot([A]),
      RULES,
    );
    expect(result.charges[0]).toMatchObject({ amountPaisa: 5000, vatPaisa: 652 });
    expect(result.totals.billDiscountPaisa).toBe(500); // 5% of the items only
    expect(result.totals.netPaisa).toBe(9500 + 5000);
    expect(result.totals.vatPaisa).toBe((result.lines[0]?.vatPaisa ?? 0) + 652);
    expectBalanced(result);
  });
});

describe("effective unit price (docs/07 §3.3)", () => {
  it("uses the branch override, else the zone price, else the base price", () => {
    const zone = item({ sku: "Z", basePricePaisa: 10_000, zonePricePaisa: 9500 });
    const branch = item({
      sku: "BR",
      basePricePaisa: 10_000,
      zonePricePaisa: 9500,
      branchPricePaisa: 9000,
    });
    const result = priceCart(
      cart([line(A.variantId, 1000), line(zone.variantId, 1000), line(branch.variantId, 1000)]),
      snapshot([A, zone, branch]),
      RULES,
    );
    expect(result.lines.map((l) => [l.unitPricePaisa, l.priceSource])).toEqual([
      [10_000, "base"],
      [9500, "zone"],
      [9000, "branch"],
    ]);
  });

  it("applies a quantity tier on the SKU's total quantity across lines (PRC-08)", () => {
    const tiered = item({
      sku: "T",
      basePricePaisa: 10_000,
      tiers: [
        { minQtyMilli: 6000, pricePaisa: 9000 },
        { minQtyMilli: 12_000, pricePaisa: 8500 },
      ],
    });
    const result = priceCart(
      cart([line(tiered.variantId, 3000), line(tiered.variantId, 3000)]),
      snapshot([tiered]),
      RULES,
    );
    expect(result.lines.map((l) => [l.unitPricePaisa, l.priceSource, l.grossPaisa])).toEqual([
      [9000, "tier", 27_000],
      [9000, "tier", 27_000],
    ]);
    expect(result.savings.quantityPricePaisa).toBe(6000);
  });

  it("gives customer-group and contract prices to the customer they belong to (CUS-04, B2B-02)", () => {
    const priced = item({
      sku: "G",
      basePricePaisa: 10_000,
      groupPrices: [{ groupId: "wholesale", pricePaisa: 9200 }],
      priceListPrices: [{ priceListId: "contract-1", minQtyMilli: 2000, pricePaisa: 8800 }],
    });
    const customer: PricingCustomer = { id: "c1", groupId: "wholesale", priceListId: "contract-1" };
    const one = priceCart(
      cart([line(priced.variantId, 1000)], { customerId: "c1" }),
      snapshot([priced], { customer }),
      RULES,
    );
    expect(one.lines[0]).toMatchObject({ unitPricePaisa: 9200, priceSource: "group" });
    expect(one.savings.memberPaisa).toBe(800);
    const two = priceCart(
      cart([line(priced.variantId, 2000)], { customerId: "c1" }),
      snapshot([priced], { customer }),
      RULES,
    );
    expect(two.lines[0]).toMatchObject({ unitPricePaisa: 8800, priceSource: "price_list" });
    const walkIn = priceCart(cart([line(priced.variantId, 2000)]), snapshot([priced]), RULES);
    expect(walkIn.lines[0]).toMatchObject({ unitPricePaisa: 10_000, priceSource: "base" });
  });

  it("never sells above the MRP of the batch sold (CAT-18, VAT-07)", () => {
    const capped = item({
      sku: "M",
      basePricePaisa: 12_000,
      mrpPaisa: 12_500,
      batches: [{ batchId: "b-old", expiryDate: null, mrpPaisa: 11_000 }],
    });
    const result = priceCart(
      cart([line(capped.variantId, 2000, { batchId: "b-old" }), line(capped.variantId, 1000)]),
      snapshot([capped]),
      RULES,
    );
    expect(result.lines[0]).toMatchObject({
      unitPricePaisa: 11_000,
      priceSource: "mrp_cap",
      mrpPaisa: 11_000,
    });
    expect(result.lines[1]).toMatchObject({ unitPricePaisa: 12_000, mrpPaisa: 12_500 });
    expect(result.issues).toEqual([
      expect.objectContaining({ code: "PRICE_CAPPED_AT_MRP", severity: "warning" }),
    ]);
    expect(result.status.blocked).toBe(false);
  });

  it("blocks a typed price above the MRP and asks approval for any typed price", () => {
    const capped = item({ sku: "M2", basePricePaisa: 12_000, mrpPaisa: 12_500 });
    const above = priceCart(
      cart([line(capped.variantId, 1000, { priceOverride: { pricePaisa: 13_000 } })]),
      snapshot([capped]),
      RULES,
    );
    expect(codes(above)).toEqual(["PRICE_ABOVE_MRP", "PRICE_OVERRIDE"]);
    expect(above.status.blocked).toBe(true);
    const approved = priceCart(
      cart([
        line(capped.variantId, 1000, { priceOverride: { pricePaisa: 11_500, approvalId: "ov-1" } }),
      ]),
      snapshot([capped]),
      RULES,
    );
    expect(approved.lines[0]).toMatchObject({ unitPricePaisa: 11_500, priceSource: "override" });
    expect(approved.issues[0]).toMatchObject({
      code: "PRICE_OVERRIDE",
      severity: "approval",
      approved: true,
    });
    expect(approved.status.needsApproval).toBe(false);
  });

  it("hard-blocks a price above the government-fixed price (PRC-10)", () => {
    const fixed = item({ sku: "GOV", basePricePaisa: 10_000, governmentMaxPricePaisa: 9500 });
    const result = priceCart(cart([line(fixed.variantId, 1000)]), snapshot([fixed]), RULES);
    expect(result.issues[0]).toMatchObject({
      code: "PRICE_ABOVE_GOVERNMENT_MAX",
      severity: "error",
    });
    expect(result.status.blocked).toBe(true);
  });

  it("sells a near-expiry batch at its markdown price (PRC-09)", () => {
    const yogurt = item({
      sku: "YOG",
      basePricePaisa: 9000,
      batches: [
        { batchId: "b-near", expiryDate: "2026-12-02", mrpPaisa: null, markdownPricePaisa: 6000 },
        { batchId: "b-fresh", expiryDate: "2026-12-20", mrpPaisa: null },
      ],
    });
    const result = priceCart(
      cart([
        line(yogurt.variantId, 2000, { batchId: "b-near" }),
        line(yogurt.variantId, 1000, { batchId: "b-fresh" }),
      ]),
      snapshot([yogurt]),
      RULES,
    );
    expect(result.lines.map((l) => [l.unitPricePaisa, l.priceSource])).toEqual([
      [6000, "markdown"],
      [9000, "base"],
    ]);
    expect(result.savings.promotionPaisa).toBe(6000);
  });

  it("charges exactly the price printed on a price-embedded scale label", () => {
    const fish = item({ sku: "FISH", basePricePaisa: 12_000, saleType: "weight" });
    const result = priceCart(
      cart([line(fish.variantId, 417, { labelPricePaisa: 5000 })]),
      snapshot([fish]),
      RULES,
    );
    expect(result.lines[0]).toMatchObject({
      grossPaisa: 5000,
      priceSource: "label",
      qtyMilli: 417,
    });
  });
});

describe("line checks", () => {
  it("reports unknown items, bad quantities, blocked products and expired batches", () => {
    const blocked = item({ sku: "BL", status: "blocked" });
    const tobacco = item({ sku: "TB", saleBlockedReason: "Tobacco sale is off at this branch" });
    const milk = item({
      sku: "MI",
      batches: [{ batchId: "b1", expiryDate: "2026-11-30", mrpPaisa: null }],
    });
    const result = priceCart(
      cart([
        line("missing", 1000),
        line(A.variantId, 0),
        line(A.variantId, 1500),
        line(blocked.variantId, 1000),
        line(tobacco.variantId, 1000),
        line(milk.variantId, 1000, { batchId: "b1" }),
        line(milk.variantId, 1000, { batchId: "b9" }),
      ]),
      snapshot([A, blocked, tobacco, milk]),
      RULES,
    );
    expect(codes(result)).toEqual([
      "UNKNOWN_ITEM",
      "QTY_INVALID",
      "QTY_NOT_WHOLE",
      "PRODUCT_BLOCKED",
      "PRODUCT_BLOCKED",
      "BATCH_EXPIRED",
      "UNKNOWN_BATCH",
    ]);
    expect(result.lines).toHaveLength(5);
    expect(result.status.blocked).toBe(true);
  });

  it("throws on malformed input instead of guessing", () => {
    expect(() => priceCart(cart([line(A.variantId, 1.5)]), snapshot([A]), RULES)).toThrow(
      RangeError,
    );
    expect(() => priceCart(cart([], { at: "yesterday" }), snapshot([A]), RULES)).toThrow(
      RangeError,
    );
    expect(() => priceCart(cart([]), snapshot([A, A]), RULES)).toThrow(RangeError);
    const badBatch = item({
      sku: "BB",
      batches: [{ batchId: "b", expiryDate: null, mrpPaisa: -1 }],
    });
    expect(() => priceCart(cart([]), snapshot([badBatch]), RULES)).toThrow(RangeError);
    expect(() => priceCart(cart([], { customerId: "c1" }), snapshot([A]), RULES)).toThrow(
      RangeError,
    );
    expect(() =>
      priceCart(
        cart([line(A.variantId, 1000, { manualDiscount: { kind: "percent", percentBp: 10_001 } })]),
        snapshot([A]),
        RULES,
      ),
    ).toThrow(RangeError);
  });
});

describe("line promotions (PRC-04, PRC-05)", () => {
  const weighed = item({ sku: "RICE", basePricePaisa: 8000, saleType: "weight" });

  it("applies percentage, amount-per-unit and special-price promotions", () => {
    const percent = promotion(
      { type: "percent", percentBp: 1250 },
      { targets: [variantTarget(A.variantId)] },
    );
    const amount = promotion(
      { type: "amount", amountPaisa: 500 },
      { targets: [variantTarget(weighed.variantId)] },
    );
    const fixed = item({ sku: "FX", basePricePaisa: 6000 });
    const special = promotion(
      { type: "fixed_price", pricePaisa: 4999 },
      { targets: [variantTarget(fixed.variantId)] },
    );
    const result = priceCart(
      cart([line(A.variantId, 3000), line(weighed.variantId, 2500), line(fixed.variantId, 2000)]),
      snapshot([A, weighed, fixed], { promotions: [percent, amount, special] }),
      RULES,
    );
    expect(
      result.lines.map((l) => [l.lineDiscountPaisa, l.promotionId, l.lineDiscountKind]),
    ).toEqual([
      [3750, percent.id, "promotion"],
      [1250, amount.id, "promotion"], // ৳5 off per kg × 2.5 kg
      [2002, special.id, "promotion"], // 12000 − 9998
    ]);
    expect(result.savings.promotionPaisa).toBe(7002);
    expectBalanced(result);
  });

  it("gives each line only its best promotion, ties by priority, then the earliest end, then id", () => {
    const small = promotion(
      { type: "percent", percentBp: 500 },
      { id: "p-small", targets: [variantTarget(A.variantId)] },
    );
    const big = promotion(
      { type: "amount", amountPaisa: 1000 },
      { id: "p-big", targets: [variantTarget(A.variantId)] },
    );
    const result = priceCart(
      cart([line(A.variantId, 1000)]),
      snapshot([A], { promotions: [small, big] }),
      RULES,
    );
    expect(result.lines[0]).toMatchObject({ promotionId: "p-big", lineDiscountPaisa: 1000 });

    const tie = (id: string, extra: object) =>
      promotion(
        { type: "percent", percentBp: 1000 },
        { id, targets: [variantTarget(A.variantId)], ...extra },
      );
    const byPriority = priceCart(
      cart([line(A.variantId, 1000)]),
      snapshot([A], { promotions: [tie("p-1", { priority: 1 }), tie("p-2", { priority: 5 })] }),
      RULES,
    );
    expect(byPriority.lines[0]?.promotionId).toBe("p-2");
    const byEnd = priceCart(
      cart([line(A.variantId, 1000)]),
      snapshot([A], {
        promotions: [
          tie("p-3", { endsAt: "2027-02-01T00:00:00.000Z" }),
          tie("p-4", { endsAt: "2027-01-01T00:00:00.000Z" }),
          tie("p-5", {}),
        ],
      }),
      RULES,
    );
    expect(byEnd.lines[0]?.promotionId).toBe("p-4");
    const byId = priceCart(
      cart([line(A.variantId, 1000)]),
      snapshot([A], { promotions: [tie("p-9", {}), tie("p-8", {})] }),
      RULES,
    );
    expect(byId.lines[0]?.promotionId).toBe("p-8");
  });

  it("matches products, categories (with ancestors) and brands, and honours exclusions (PRC-17)", () => {
    const tea = item({ sku: "TEA", categoryIds: ["cat-tea", "cat-drinks"], brandId: "brand-x" });
    const coffee = item({
      sku: "COF",
      categoryIds: ["cat-coffee", "cat-drinks"],
      brandId: "brand-y",
    });
    const flagged = item({ sku: "FLG", categoryIds: ["cat-drinks"], promotionExcluded: true });
    const drinks = promotion(
      { type: "percent", percentBp: 1000 },
      {
        targets: [{ type: "category", id: "cat-drinks" }],
        exclusions: [{ type: "brand", id: "brand-y" }],
      },
    );
    const result = priceCart(
      cart([
        line(tea.variantId, 1000),
        line(coffee.variantId, 1000),
        line(flagged.variantId, 1000),
      ]),
      snapshot([tea, coffee, flagged], { promotions: [drinks] }),
      RULES,
    );
    expect(result.lines.map((l) => l.lineDiscountPaisa)).toEqual([1000, 0, 0]);
  });

  it("never discounts infant formula in any way (PRC-18)", () => {
    const formula = item({
      sku: "INF",
      discountRestricted: true,
      tiers: [{ minQtyMilli: 1000, pricePaisa: 9000 }],
      groupPrices: [{ groupId: "g", pricePaisa: 8000 }],
    });
    const all = promotion({ type: "percent", percentBp: 1000 }, { appliesToAll: true });
    const billWide = promotion({
      type: "bill_discount",
      tiers: [{ minBillPaisa: 0, reward: { kind: "percent", percentBp: 1000 } }],
    });
    const result = priceCart(
      cart([line(formula.variantId, 1000), line(A.variantId, 1000)], {
        customerId: "c1",
        billDiscount: { kind: "amount", amountPaisa: 100 },
      }),
      snapshot([formula, A], {
        promotions: [all, billWide],
        customer: { id: "c1", groupId: "g", groupDiscountBp: 500 },
      }),
      RULES,
    );
    expect(result.lines[0]).toMatchObject({
      lineDiscountPaisa: 0,
      billDiscountPaisa: 0,
      netPaisa: 10_000,
    });
    expect(result.lines[1]?.lineDiscountPaisa).toBe(1000);
    const manual = priceCart(
      cart([
        line(formula.variantId, 1000, { manualDiscount: { kind: "amount", amountPaisa: 100 } }),
      ]),
      snapshot([formula]),
      RULES,
    );
    expect(codes(manual)).toEqual(["DISCOUNT_RESTRICTED"]);
    expect(manual.lines[0]?.lineDiscountPaisa).toBe(0);
    const billOnly = priceCart(
      cart([line(formula.variantId, 1000)], { billDiscount: { kind: "amount", amountPaisa: 100 } }),
      snapshot([formula]),
      RULES,
    );
    expect(codes(billOnly)).toEqual(["DISCOUNT_RESTRICTED"]);
  });

  it("gives the member discount when no promotion beats it, never on top of a group price", () => {
    const promo = promotion(
      { type: "percent", percentBp: 300 },
      { targets: [variantTarget(A.variantId)] },
    );
    const groupPriced = item({ sku: "GP", groupPrices: [{ groupId: "staff", pricePaisa: 9000 }] });
    const customer: PricingCustomer = { id: "c1", groupId: "staff", groupDiscountBp: 500 };
    const result = priceCart(
      cart([line(A.variantId, 1000), line(groupPriced.variantId, 1000)], { customerId: "c1" }),
      snapshot([A, groupPriced], { promotions: [promo], customer }),
      RULES,
    );
    expect(result.lines[0]).toMatchObject({
      lineDiscountPaisa: 500,
      lineDiscountKind: "member",
      promotionId: null,
    });
    expect(result.lines[1]).toMatchObject({ unitPricePaisa: 9000, lineDiscountPaisa: 0 });
    expect(result.savings.memberPaisa).toBe(500 + 1000);
  });

  it("respects branch, channel, dates, happy hours and customer eligibility (PRC-03)", () => {
    const target = { targets: [variantTarget(A.variantId)] };
    const p = (extra: object) =>
      promotion({ type: "percent", percentBp: 1000 }, { ...target, ...extra });
    const run = (
      promotions: ReturnType<typeof p>[],
      extra: object = {},
      customer: PricingCustomer | null = null,
    ) =>
      priceCart(
        cart([line(A.variantId, 1000)], {
          ...(customer ? { customerId: customer.id } : {}),
          ...extra,
        }),
        snapshot([A], { promotions, customer }),
        RULES,
      ).lines[0]?.lineDiscountPaisa;
    expect(run([p({ branchIds: ["other-branch"] })])).toBe(0);
    expect(run([p({ channels: ["online"] })])).toBe(0);
    expect(run([p({ channels: ["online"] })], { channel: "online" })).toBe(1000);
    expect(run([p({ startsAt: "2026-12-02T00:00:00.000Z" })])).toBe(0);
    expect(run([p({ endsAt: AT })])).toBe(0); // ends exactly now
    // Tuesday 12:00 Dhaka.
    const lunch = { daysOfWeek: [2], windows: [{ from: "11:30", to: "13:00" }] };
    expect(run([p({ schedule: lunch })])).toBe(1000);
    expect(run([p({ schedule: { ...lunch, daysOfWeek: [3] } })])).toBe(0);
    const lateNight = { daysOfWeek: [1], windows: [{ from: "22:00", to: "02:00" }] };
    expect(run([p({ schedule: lateNight })], { at: "2026-11-30T19:30:00.000Z" })).toBe(1000); // Tue 01:30
    expect(run([p({ schedule: lateNight })], { at: "2026-11-30T20:30:00.000Z" })).toBe(0); // Tue 02:30
    const member = { eligibility: { memberOnly: true, customerGroupIds: [], tierIds: [] } };
    expect(run([p(member)])).toBe(0);
    expect(run([p(member)], {}, { id: "c1", groupId: null })).toBe(1000);
    const gold = { eligibility: { memberOnly: true, customerGroupIds: [], tierIds: ["gold"] } };
    expect(run([p(gold)], {}, { id: "c1", groupId: null, tierId: "silver" })).toBe(0);
    expect(run([p(gold)], {}, { id: "c1", groupId: null, tierId: "gold" })).toBe(1000);
    expect(run([p({ remainingUses: 0 })])).toBe(0);
    expect(run([p({ remainingBudgetPaisa: 0 })])).toBe(0);
  });

  it("caps a promotion at its per-bill maximum and remaining budget (PRC-15)", () => {
    const capped = promotion(
      { type: "percent", percentBp: 2000 },
      {
        targets: [variantTarget(A.variantId)],
        maxDiscountPerBillPaisa: 3000,
        remainingBudgetPaisa: 2500,
      },
    );
    const result = priceCart(
      cart([line(A.variantId, 1000), line(A.variantId, 2000)]),
      snapshot([A], { promotions: [capped] }),
      RULES,
    );
    expect(result.lines.map((l) => l.lineDiscountPaisa)).toEqual([833, 1667]);
    expect(result.promotions[0]?.discountPaisa).toBe(2500);
  });

  it("records the funder's share of a funded promotion (PRC-19)", () => {
    const funded = promotion(
      { type: "percent", percentBp: 1000 },
      {
        targets: [variantTarget(A.variantId)],
        funding: { source: "supplier", funderId: "sup-1", shareBp: 6000 },
      },
    );
    const result = priceCart(
      cart([line(A.variantId, 3000)]),
      snapshot([A], { promotions: [funded] }),
      RULES,
    );
    expect(result.promotions[0]).toMatchObject({
      discountPaisa: 3000,
      fundedPaisa: 1800,
      funderId: "sup-1",
    });
  });
});

describe("group promotions (PRC-04, PRC-13)", () => {
  const soap = item({ sku: "SOAP", basePricePaisa: 4000 });
  const shampoo = item({ sku: "SHAM", basePricePaisa: 30_000 });
  const conditioner = item({ sku: "COND", basePricePaisa: 20_000 });
  const x1 = item({ sku: "X1", basePricePaisa: 4000, categoryIds: ["cat-x"] });
  const x2 = item({ sku: "X2", basePricePaisa: 3500, categoryIds: ["cat-x"] });
  const x3 = item({ sku: "X3", basePricePaisa: 3000, categoryIds: ["cat-x"] });
  const catX = [{ type: "category" as const, id: "cat-x" }];

  it("buy 2 get 1: the free unit becomes its own line at 100% off (docs/07 §4.7)", () => {
    const b2g1 = promotion(
      { type: "buy_x_get_y", buyQtyMilli: 2000, getQtyMilli: 1000 },
      { targets: [variantTarget(soap.variantId)] },
    );
    const result = priceCart(
      cart([line(soap.variantId, 3000, { id: "s1" })]),
      snapshot([soap], { promotions: [b2g1] }),
      RULES,
    );
    expect(
      result.lines.map((l) => [
        l.lineId,
        l.sourceLineId,
        l.qtyMilli,
        l.grossPaisa,
        l.lineDiscountPaisa,
        l.isReward,
        l.promotionId,
      ]),
    ).toEqual([
      ["s1", "s1", 2000, 8000, 0, false, b2g1.id],
      ["s1:reward", "s1", 1000, 4000, 4000, true, b2g1.id],
    ]);
    expect(result.totals.netPaisa).toBe(8000);
    expect(result.promotions[0]).toMatchObject({ discountPaisa: 4000, applications: 1 });
    const seven = priceCart(
      cart([line(soap.variantId, 7000)]),
      snapshot([soap], { promotions: [b2g1] }),
      RULES,
    );
    expect(seven.lines.map((l) => [l.qtyMilli, l.lineDiscountPaisa])).toEqual([
      [5000, 0],
      [2000, 8000],
    ]);
    expectBalanced(seven);
  });

  it("hints at a reward not yet in the cart, or adds it when the promotion says so", () => {
    const hintOnly = promotion(
      { type: "buy_x_get_y", buyQtyMilli: 2000, getQtyMilli: 1000 },
      { targets: [variantTarget(soap.variantId)] },
    );
    const two = cart([line(soap.variantId, 2000)]);
    const hinted = priceCart(two, snapshot([soap], { promotions: [hintOnly] }), RULES);
    expect(hinted.totals.discountPaisa).toBe(0);
    expect(hinted.rewardHints).toEqual([
      { promotionId: hintOnly.id, variantId: soap.variantId, qtyMilli: 1000 },
    ]);

    const auto = promotion(
      {
        type: "buy_x_get_y",
        buyQtyMilli: 2000,
        getQtyMilli: 1000,
        autoAddRewardVariantId: soap.variantId,
      },
      { targets: [variantTarget(soap.variantId)] },
    );
    const added = priceCart(two, snapshot([soap], { promotions: [auto] }), RULES);
    expect(
      added.lines.map((l) => [
        l.lineId,
        l.sourceLineId,
        l.qtyMilli,
        l.lineDiscountPaisa,
        l.isReward,
      ]),
    ).toEqual([
      [two.lines[0]?.id, two.lines[0]?.id, 2000, 0, false],
      [`reward:${auto.id}`, null, 1000, 4000, true],
    ]);
    const declined = priceCart(
      { ...two, declinedRewardPromotionIds: [auto.id] },
      snapshot([soap], { promotions: [auto] }),
      RULES,
    );
    expect(declined.lines).toHaveLength(1);
    expect(declined.rewardHints).toEqual([]);
  });

  it("buy one get another item at half price, rewarding the cheapest reward units", () => {
    const deal = promotion(
      {
        type: "buy_x_get_y",
        buyQtyMilli: 1000,
        getQtyMilli: 1000,
        rewardTargets: [variantTarget(conditioner.variantId)],
        rewardPercentBp: 5000,
      },
      { targets: [variantTarget(shampoo.variantId)] },
    );
    const result = priceCart(
      cart([line(shampoo.variantId, 1000), line(conditioner.variantId, 2000, { id: "cond" })]),
      snapshot([shampoo, conditioner], { promotions: [deal] }),
      RULES,
    );
    expect(
      result.lines.map((l) => [
        l.lineId,
        l.qtyMilli,
        l.grossPaisa,
        l.lineDiscountPaisa,
        l.promotionId,
      ]),
    ).toEqual([
      [expect.any(String), 1000, 30_000, 0, deal.id],
      ["cond", 1000, 20_000, 0, deal.id],
      ["cond:reward", 1000, 20_000, 10_000, deal.id],
    ]);
  });

  it("N for a set price takes the most expensive units into the sets", () => {
    const threeFor100 = promotion(
      { type: "multi_buy", qtyMilli: 3000, pricePaisa: 10_000 },
      { targets: catX },
    );
    const result = priceCart(
      cart([line(x1.variantId, 2000), line(x2.variantId, 1000), line(x3.variantId, 2000)]),
      snapshot([x1, x2, x3], { promotions: [threeFor100] }),
      RULES,
    );
    expect(result.lines.map((l) => [l.lineDiscountPaisa, l.promotionId])).toEqual([
      [1043, threeFor100.id],
      [457, threeFor100.id],
      [0, null],
    ]);
    expectBalanced(result);
  });

  it("mix and match: cheapest of each set free, or a percentage off the sets", () => {
    const cheapestFree = promotion(
      {
        type: "mix_and_match",
        qtyMilli: 3000,
        reward: { kind: "cheapest_free", freeQtyMilli: 1000 },
      },
      { targets: catX },
    );
    const lines = [line(x1.variantId, 2000), line(x2.variantId, 1000), line(x3.variantId, 2000)];
    const free = priceCart(
      cart(lines),
      snapshot([x1, x2, x3], { promotions: [cheapestFree] }),
      RULES,
    );
    expect(free.lines.map((l) => [l.variantId, l.lineDiscountPaisa, l.isReward])).toEqual([
      [x1.variantId, 0, false],
      [x2.variantId, 3500, true],
      [x3.variantId, 0, false],
    ]);
    const percent = promotion(
      { type: "mix_and_match", qtyMilli: 2000, reward: { kind: "percent", percentBp: 2000 } },
      { targets: catX },
    );
    const off = priceCart(cart(lines), snapshot([x1, x2, x3], { promotions: [percent] }), RULES);
    expect(off.lines.map((l) => l.lineDiscountPaisa)).toEqual([1600, 700, 600]);
  });

  it("bundle price for a fixed set of components", () => {
    const tea = item({ sku: "TEA2", basePricePaisa: 15_000 });
    const sugar = item({ sku: "SUG", basePricePaisa: 9000 });
    const bundle = promotion({
      type: "bundle_price",
      components: [
        { target: variantTarget(tea.variantId), qtyMilli: 1000 },
        { target: variantTarget(sugar.variantId), qtyMilli: 1000 },
      ],
      pricePaisa: 22_000,
    });
    const result = priceCart(
      cart([line(tea.variantId, 2000), line(sugar.variantId, 1000)]),
      snapshot([tea, sugar], { promotions: [bundle] }),
      RULES,
    );
    expect(result.lines.map((l) => l.lineDiscountPaisa)).toEqual([1250, 750]);
    expect(result.promotions[0]).toMatchObject({ discountPaisa: 2000, applications: 1 });
  });

  it("takes a group promotion only when it beats the lines' own best promotions", () => {
    const twentyOff = promotion(
      { type: "percent", percentBp: 2000 },
      { targets: [variantTarget(A.variantId)] },
    );
    const twoFor190 = promotion(
      { type: "multi_buy", qtyMilli: 2000, pricePaisa: 19_000 },
      { targets: [variantTarget(A.variantId)] },
    );
    const result = priceCart(
      cart([line(A.variantId, 2000)]),
      snapshot([A], { promotions: [twentyOff, twoFor190] }),
      RULES,
    );
    expect(result.lines[0]).toMatchObject({ promotionId: twentyOff.id, lineDiscountPaisa: 4000 });
    const twoFor150 = promotion(
      { type: "multi_buy", qtyMilli: 2000, pricePaisa: 15_000 },
      { targets: [variantTarget(A.variantId)] },
    );
    const better = priceCart(
      cart([line(A.variantId, 2000)]),
      snapshot([A], { promotions: [twentyOff, twoFor150] }),
      RULES,
    );
    expect(better.lines[0]).toMatchObject({ promotionId: twoFor150.id, lineDiscountPaisa: 5000 });
  });
});

describe("manual discounts (PRC-06)", () => {
  it("replaces the line promotion and asks approval above the cashier's limit", () => {
    const promo = promotion(
      { type: "percent", percentBp: 500 },
      { targets: [variantTarget(A.variantId)] },
    );
    const within = priceCart(
      cart([
        line(A.variantId, 1000, {
          manualDiscount: { kind: "percent", percentBp: 1000, reason: "dented" },
        }),
      ]),
      snapshot([A], { promotions: [promo] }),
      RULES,
    );
    expect(within.lines[0]).toMatchObject({
      lineDiscountPaisa: 1000,
      lineDiscountKind: "manual",
      promotionId: null,
    });
    expect(within.issues).toEqual([]);
    const above = priceCart(
      cart([line(A.variantId, 1000, { manualDiscount: { kind: "amount", amountPaisa: 1500 } })]),
      snapshot([A]),
      RULES,
    );
    expect(above.issues[0]).toMatchObject({
      code: "DISCOUNT_LIMIT",
      severity: "approval",
      approved: false,
    });
    expect(above.status).toMatchObject({ needsApproval: true, canComplete: false });
    const tooMuch = priceCart(
      cart([line(A.variantId, 1000, { manualDiscount: { kind: "amount", amountPaisa: 10_001 } })]),
      snapshot([A]),
      RULES,
    );
    expect(codes(tooMuch)).toEqual(["DISCOUNT_TOO_LARGE"]);
    expect(tooMuch.lines[0]?.lineDiscountPaisa).toBe(0);
  });

  it("checks the absolute paisa limits too", () => {
    const result = priceCart(
      cart([line(A.variantId, 1000, { manualDiscount: { kind: "amount", amountPaisa: 600 } })], {
        billDiscount: { kind: "amount", amountPaisa: 300, approvalId: "ov-9" },
      }),
      snapshot([A]),
      { ...RULES, discountLimits: { lineBp: 1000, billBp: 1000, linePaisa: 500, billPaisa: 200 } },
    );
    expect(result.issues.map((i) => [i.code, i.approved])).toEqual([
      ["DISCOUNT_LIMIT", false],
      ["DISCOUNT_LIMIT", true],
    ]);
  });
});

describe("bill discounts (docs/07 §4.3)", () => {
  const big = item({ sku: "BIG", basePricePaisa: 30_000 });
  const excluded = item({ sku: "EXC", basePricePaisa: 25_000, promotionExcluded: true });
  const mid = item({ sku: "MID", basePricePaisa: 20_000 });
  const lines = () => [
    line(big.variantId, 1000),
    line(excluded.variantId, 1000),
    line(mid.variantId, 1000),
  ];

  it("spreads a bill promotion over eligible lines by line total, exactly", () => {
    const tenPercent = promotion({
      type: "bill_discount",
      tiers: [
        { minBillPaisa: 40_000, reward: { kind: "percent", percentBp: 1000 } },
        { minBillPaisa: 60_000, reward: { kind: "percent", percentBp: 2000 } },
      ],
    });
    const result = priceCart(
      cart(lines(), { billDiscount: { kind: "amount", amountPaisa: 1000 } }),
      snapshot([big, excluded, mid], { promotions: [tenPercent] }),
      RULES,
    );
    // Eligible bill 50000 (the excluded line does not count): 10% = 5000.
    expect(result.billDiscounts).toEqual([
      { kind: "promotion", promotionId: tenPercent.id, couponCode: null, amountPaisa: 5000 },
      { kind: "manual", promotionId: null, couponCode: null, amountPaisa: 1000 },
    ]);
    expect(result.lines.map((l) => l.billDiscountPaisa)).toEqual([3000 + 386, 357, 2000 + 257]);
    expect(result.totals.billDiscountPaisa).toBe(6000);
    expectBalanced(result);
  });

  it("applies the best exclusive bill promotion, then stackable ones on what is left", () => {
    const amount = promotion({
      type: "bill_discount",
      tiers: [{ minBillPaisa: 0, reward: { kind: "amount", amountPaisa: 4000 } }],
    });
    const percent = promotion({
      type: "bill_discount",
      tiers: [
        { minBillPaisa: 0, reward: { kind: "percent", percentBp: 500, maxDiscountPaisa: 3000 } },
      ],
    });
    const stack = promotion({
      type: "bill_discount",
      tiers: [{ minBillPaisa: 0, reward: { kind: "percent", percentBp: 1000 } }],
      stackable: true,
    });
    const result = priceCart(
      cart([line(big.variantId, 1000), line(mid.variantId, 1000)]),
      snapshot([big, mid], { promotions: [amount, percent, stack] }),
      RULES,
    );
    // Exclusive: ৳40 beats 5% (৳25); then 10% of the remaining ৳460.
    expect(result.billDiscounts.map((d) => [d.promotionId, d.amountPaisa])).toEqual([
      [amount.id, 4000],
      [stack.id, 4600],
    ]);
    expectBalanced(result);
  });

  it("adds a free gift once the bill reaches the threshold", () => {
    const bag = item({ sku: "BAG", basePricePaisa: 1500 });
    const gift = promotion({
      type: "bill_discount",
      tiers: [
        {
          minBillPaisa: 40_000,
          reward: { kind: "free_item", variantId: bag.variantId, qtyMilli: 1000 },
        },
      ],
    });
    const result = priceCart(
      cart([line(big.variantId, 1000), line(mid.variantId, 1000)]),
      snapshot([big, mid, bag], { promotions: [gift] }),
      RULES,
    );
    expect(result.lines[2]).toMatchObject({
      lineId: `gift:${gift.id}`,
      variantId: bag.variantId,
      grossPaisa: 1500,
      lineDiscountPaisa: 1500,
      netPaisa: 0,
      isReward: true,
    });
    expect(result.totals.netPaisa).toBe(50_000);
    const below = priceCart(
      cart([line(mid.variantId, 1000)]),
      snapshot([mid, bag], { promotions: [gift] }),
      RULES,
    );
    expect(below.lines).toHaveLength(1);
  });

  it("refuses a manual bill discount larger than the bill", () => {
    const result = priceCart(
      cart([line(mid.variantId, 1000)], { billDiscount: { kind: "amount", amountPaisa: 20_001 } }),
      snapshot([mid]),
      RULES,
    );
    expect(codes(result)).toEqual(["DISCOUNT_TOO_LARGE"]);
    expect(result.totals.billDiscountPaisa).toBe(0);
  });

  it("applies a tender offer only when paid by that method or card BIN (PRC-14)", () => {
    const bkash = promotion(
      {
        type: "bill_discount",
        tiers: [
          { minBillPaisa: 0, reward: { kind: "percent", percentBp: 1000, maxDiscountPaisa: 1500 } },
        ],
      },
      {
        tender: {
          methods: ["bkash"],
          cardBinPrefixes: [],
          campaignCodes: [],
          minTenderPaisa: 0,
        } as never,
      },
    );
    const items = snapshot([mid], { promotions: [bkash] });
    const cash = priceCart(
      cart([line(mid.variantId, 1000)], { payments: [{ method: "cash", amountPaisa: 20_000 }] }),
      items,
      RULES,
    );
    expect(cash.totals.billDiscountPaisa).toBe(0);
    const paid = priceCart(
      cart([line(mid.variantId, 1000)], { payments: [{ method: "bkash", amountPaisa: 18_500 }] }),
      items,
      RULES,
    );
    expect(paid.totals).toMatchObject({
      billDiscountPaisa: 1500,
      totalPaisa: 18_500,
      balanceDuePaisa: 0,
    });

    const binOffer = promotion(
      {
        type: "bill_discount",
        tiers: [{ minBillPaisa: 0, reward: { kind: "amount", amountPaisa: 1000 } }],
      },
      {
        tender: {
          methods: ["card"],
          cardBinPrefixes: ["4321"],
          campaignCodes: [],
          minTenderPaisa: 0,
        } as never,
      },
    );
    const otherCard = priceCart(
      cart([line(mid.variantId, 1000)], {
        payments: [{ method: "card", amountPaisa: 20_000, cardBin: "555511" }],
      }),
      snapshot([mid], { promotions: [binOffer] }),
      RULES,
    );
    expect(otherCard.totals.billDiscountPaisa).toBe(0);
    const ourCard = priceCart(
      cart([line(mid.variantId, 1000)], {
        payments: [{ method: "card", amountPaisa: 19_000, cardBin: "432199" }],
      }),
      snapshot([mid], { promotions: [binOffer] }),
      RULES,
    );
    expect(ourCard.totals.billDiscountPaisa).toBe(1000);
  });
});

describe("coupons (PRC-07)", () => {
  const offer = promotion(
    { type: "percent", percentBp: 1000 },
    { id: "p-coupon", couponOnly: true, targets: [variantTarget(A.variantId)] },
  );
  const coupon = { code: "SAVE10", promotionId: "p-coupon", minBillPaisa: 0 };

  it("unlocks a coupon-only promotion, matching the code without regard to case", () => {
    const without = priceCart(
      cart([line(A.variantId, 1000)]),
      snapshot([A], { promotions: [offer], coupons: [coupon] }),
      RULES,
    );
    expect(without.totals.discountPaisa).toBe(0);
    const withCode = priceCart(
      cart([line(A.variantId, 1000)], { couponCodes: [" save10 "] }),
      snapshot([A], { promotions: [offer], coupons: [coupon] }),
      RULES,
    );
    expect(withCode.lines[0]).toMatchObject({
      lineDiscountPaisa: 1000,
      lineDiscountKind: "coupon",
    });
    expect(withCode.promotions[0]).toMatchObject({ couponCode: "SAVE10", kind: "coupon" });
    expect(withCode.savings.couponPaisa).toBe(1000);
  });

  it("rejects unknown, expired, used-up, other customers' and below-minimum coupons", () => {
    const run = (
      couponOverrides: object,
      extra: object = {},
      customer: PricingCustomer | null = null,
    ) =>
      codes(
        priceCart(
          cart([line(A.variantId, 1000)], {
            couponCodes: ["SAVE10"],
            ...(customer ? { customerId: customer.id } : {}),
            ...extra,
          }),
          snapshot([A], {
            promotions: [offer],
            coupons: [{ ...coupon, ...couponOverrides }],
            customer,
          }),
          RULES,
        ),
      );
    expect(run({ code: "OTHER" })).toEqual(["COUPON_INVALID"]);
    expect(run({ isActive: false })).toEqual(["COUPON_INVALID"]);
    expect(run({ validTo: AT })).toEqual(["COUPON_INVALID"]);
    expect(run({ remainingUses: 0 })).toEqual(["COUPON_USED_UP"]);
    expect(run({ remainingUsesForCustomer: 1 })).toEqual(["COUPON_NEEDS_CUSTOMER"]);
    expect(run({ customerId: "c2" }, {}, { id: "c1", groupId: null })).toEqual(["COUPON_INVALID"]);
    expect(run({ minBillPaisa: 20_000 })).toEqual(["COUPON_MIN_BILL"]);
    // The bill before the coupon's own discount counts towards the minimum.
    expect(run({ minBillPaisa: 10_000 })).toEqual([]);
  });

  it("reports a valid coupon that gives nothing", () => {
    const result = priceCart(
      cart([line(item({ sku: "Q" }).variantId, 1000)], { couponCodes: ["SAVE10"] }),
      snapshot([item({ sku: "Q" })], { promotions: [offer], coupons: [coupon] }),
      RULES,
    );
    expect(codes(result)).toEqual(["COUPON_NOT_APPLICABLE"]);
  });
});

describe("payments, points and credit (docs/07 §5, §11)", () => {
  const customer: PricingCustomer = {
    id: "c1",
    groupId: null,
    pointsBalance: 50,
    creditAvailablePaisa: 5000,
  };
  const member = (payments: object[]) =>
    priceCart(
      cart([line(A.variantId, 3000)], { customerId: "c1", payments: payments as never }),
      snapshot([A], { customer }),
      RULES,
    );

  it("takes points as a payment: VAT is still on the full value, no points earned on that part", () => {
    const result = member([
      { method: "points", points: 30 },
      { method: "cash", amountPaisa: 27_000 },
    ]);
    expect(result.totals).toMatchObject({
      netPaisa: 30_000,
      pointsRedeemed: 30,
      pointsRedeemedValuePaisa: 3000,
      paidPaisa: 30_000,
    });
    expect(result.totals.vatPaisa).toBe(3913);
    expect(result.points).toMatchObject({ eligiblePaisa: 27_000, earned: 2 });
    expect(result.issues).toEqual([]);
  });

  it("checks the minimum, the balance and the bill total for points", () => {
    expect(codes(member([{ method: "points", points: 25 }]))).toEqual(["POINTS_MIN_REDEEM"]);
    expect(codes(member([{ method: "points", points: 60 }]))).toEqual(["POINTS_INSUFFICIENT"]);
    const walkIn = priceCart(
      cart([line(A.variantId, 1000)], { payments: [{ method: "points", points: 10 }] }),
      snapshot([A]),
      RULES,
    );
    expect(codes(walkIn)).toEqual(["POINTS_NEED_CUSTOMER"]);
    const small = item({ sku: "SM", basePricePaisa: 500 });
    const over = priceCart(
      cart([line(small.variantId, 1000)], {
        customerId: "c1",
        payments: [{ method: "points", points: 10 }],
      }),
      snapshot([small], { customer }),
      RULES,
    );
    expect(codes(over)).toEqual(["POINTS_EXCEED_TOTAL", "CHANGE_NOT_CASH"]);
  });

  it("gives change only in cash", () => {
    expect(codes(member([{ method: "card", amountPaisa: 31_000 }]))).toEqual(["CHANGE_NOT_CASH"]);
    const ok = member([
      { method: "card", amountPaisa: 20_000 },
      { method: "cash", amountPaisa: 11_000 },
    ]);
    expect(ok.totals.changePaisa).toBe(1000);
    const short = member([{ method: "cash", amountPaisa: 10_000 }]);
    expect(short.totals.balanceDuePaisa).toBe(20_000);
    expect(short.status).toMatchObject({ fullyPaid: false, canComplete: false });
  });

  it("checks credit against the customer's available credit (CRD-03)", () => {
    expect(
      member([
        { method: "credit", amountPaisa: 5000 },
        { method: "cash", amountPaisa: 25_000 },
      ]).issues,
    ).toEqual([]);
    const over = member([{ method: "credit", amountPaisa: 30_000 }]);
    expect(over.issues[0]).toMatchObject({
      code: "CREDIT_LIMIT",
      severity: "approval",
      approved: false,
    });
    const walkIn = priceCart(
      cart([line(A.variantId, 1000)], { payments: [{ method: "credit", amountPaisa: 10_000 }] }),
      snapshot([A]),
      RULES,
    );
    expect(codes(walkIn)).toEqual(["CREDIT_NEEDS_CUSTOMER"]);
    const noAccount = priceCart(
      cart([line(A.variantId, 1000)], {
        customerId: "c2",
        payments: [{ method: "credit", amountPaisa: 10_000 }],
      }),
      snapshot([A], { customer: { id: "c2", groupId: null } }),
      RULES,
    );
    expect(codes(noAccount)).toEqual(["CREDIT_ACCOUNT_INACTIVE"]);
  });

  it("refuses zero or negative payments", () => {
    expect(codes(member([{ method: "cash", amountPaisa: 0 }]))).toEqual(["PAYMENT_INVALID"]);
  });

  it("earns no points on excluded items and applies the tier multiplier (MKT-01)", () => {
    const cigarettes = item({ sku: "CIG", basePricePaisa: 20_000, pointsExcluded: true });
    const result = priceCart(
      cart([line(A.variantId, 3000), line(cigarettes.variantId, 1000)], { customerId: "c1" }),
      snapshot([A, cigarettes], { customer: { ...customer, earnMultiplierBp: 15_000 } }),
      RULES,
    );
    expect(result.points).toMatchObject({ eligiblePaisa: 30_000, earned: 4 }); // floor(3 × 1.5)
    expect(result.lines[1]?.pointsEligiblePaisa).toBe(0);
  });

  it("earns nothing without loyalty consent (CUS-07, D-197)", () => {
    const result = priceCart(
      cart([line(A.variantId, 3000)], { customerId: "c1" }),
      snapshot([A], { customer: { ...customer, earnsPoints: false } }),
      RULES,
    );
    expect(result.points.earned).toBe(0);
    expect(result.points.eligiblePaisa).toBe(30_000);
  });
});

describe("purchase limits (PRC-20)", () => {
  it("counts this bill and what the customer bought in the period", () => {
    const onion = item({ sku: "ONION", saleType: "weight", purchaseLimitMilli: 5000 });
    const walkIn = priceCart(
      cart([line(onion.variantId, 3000), line(onion.variantId, 2500)]),
      snapshot([onion]),
      RULES,
    );
    expect(codes(walkIn)).toEqual(["PURCHASE_LIMIT"]);
    const member = priceCart(
      cart([line(onion.variantId, 2000)], { customerId: "c1" }),
      snapshot([onion], {
        customer: { id: "c1", groupId: null, purchasedMilli: { [onion.variantId]: 3500 } },
      }),
      RULES,
    );
    expect(codes(member)).toEqual(["PURCHASE_LIMIT"]);
  });
});

describe("pricing hash (docs/07 §5)", () => {
  const promo = promotion(
    { type: "percent", percentBp: 1000 },
    { id: "p-h", targets: [variantTarget(A.variantId)] },
  );
  const base = cart([line(A.variantId, 2000, { id: "h1" }), line(B.variantId, 1000, { id: "h2" })]);

  it("is stable and ignores key order, promotion order and free text", () => {
    const first = priceCart(base, snapshot([A, B], { promotions: [promo] }), RULES).pricingHash;
    expect(first).toMatch(/^[0-9a-f]{64}$/);
    const reordered = priceCart(
      { lines: base.lines, at: base.at, channel: base.channel, branchId: base.branchId },
      snapshot([B, A], {
        promotions: [
          promotion(
            { type: "percent", percentBp: 50 },
            { id: "p-other", targets: [variantTarget("nothing")] },
          ),
          promo,
        ],
      }),
      RULES,
    ).pricingHash;
    expect(reordered).toBe(first);
    const withReason = priceCart(
      cart([
        line(A.variantId, 2000, { id: "h1", manualDiscount: null }),
        line(B.variantId, 1000, { id: "h2" }),
      ]),
      snapshot([A, B], { promotions: [promo] }),
      RULES,
    ).pricingHash;
    expect(withReason).toBe(first);
  });

  it("changes when a price, a promotion, a quantity or a rule changes", () => {
    const first = priceCart(base, snapshot([A, B], { promotions: [promo] }), RULES).pricingHash;
    const variants = [
      priceCart(
        base,
        snapshot([{ ...A, basePricePaisa: 10_001 }, B], { promotions: [promo] }),
        RULES,
      ),
      priceCart(base, snapshot([A, B], { promotions: [] }), RULES),
      priceCart(
        cart([line(A.variantId, 3000, { id: "h1" }), line(B.variantId, 1000, { id: "h2" })]),
        snapshot([A, B], { promotions: [promo] }),
        RULES,
      ),
      priceCart(base, snapshot([A, B], { promotions: [promo] }), {
        ...RULES,
        cashRoundingStepPaisa: 50,
      }),
    ].map((result) => result.pricingHash);
    for (const hash of variants) expect(hash).not.toBe(first);
  });

  it("gives the same result whatever order the promotions arrive in", () => {
    const promotions = [
      promotion(
        { type: "percent", percentBp: 1000 },
        { id: "p-a", targets: [variantTarget(A.variantId)] },
      ),
      promotion(
        { type: "amount", amountPaisa: 1000 },
        { id: "p-b", targets: [variantTarget(A.variantId)] },
      ),
      promotion(
        { type: "multi_buy", qtyMilli: 2000, pricePaisa: 17_000 },
        { id: "p-c", targets: [variantTarget(A.variantId)] },
      ),
    ];
    const one = priceCart(base, snapshot([A, B], { promotions }), RULES);
    const two = priceCart(base, snapshot([B, A], { promotions: [...promotions].reverse() }), RULES);
    expect(two).toEqual(one);
  });
});
