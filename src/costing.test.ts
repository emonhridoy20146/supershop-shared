import { describe, expect, it } from "vitest";
import {
  allocateFefo,
  costChangeBp,
  isExpired,
  packsToBase,
  repackSplit,
  roundOrderQty,
  spreadOverLines,
  stockValue,
  unitCostOf,
  weightedAverageCost,
  wholePacksOf,
} from "./costing";

describe("unit cost and value", () => {
  it("values a quantity at a unit cost, rounding half-up", () => {
    expect(stockValue(2500, 10_000)).toBe(25_000); // 2.5 kg at ৳100/kg
    expect(stockValue(-1000, 8333)).toBe(-8333);
    expect(stockValue(1, 1)).toBe(0); // 0.001 × 1 paisa
    expect(stockValue(500, 1)).toBe(1); // half a paisa rounds up
  });

  it("derives the unit cost of a value over a quantity", () => {
    expect(unitCostOf(100_000, 12_000)).toBe(8333); // ৳1,000 carton of 12
    expect(unitCostOf(100_000, 3000)).toBe(33_333);
    expect(unitCostOf(0, 5000)).toBe(0);
    expect(() => unitCostOf(100, 0)).toThrow(RangeError);
  });
});

describe("weighted-average cost (docs/07 §7.2)", () => {
  it("blends the receipt into the stock on hand", () => {
    // 10 on hand at ৳50, receive 30 at ৳60 → (500 + 1800) / 40 = ৳57.50
    expect(
      weightedAverageCost({
        onHandMilli: 10_000,
        avgCostPaisa: 5000,
        receivedMilli: 30_000,
        receivedValuePaisa: 180_000,
      }),
    ).toBe(5750);
  });

  it("lets free units lower the average", () => {
    // 10 paid at ৳100 + 2 free → ৳1,000 / 12 = ৳83.33
    expect(
      weightedAverageCost({
        onHandMilli: 0,
        avgCostPaisa: 0,
        receivedMilli: 12_000,
        receivedValuePaisa: 100_000,
      }),
    ).toBe(8333);
  });

  it("uses the receipt cost when nothing or less than nothing is on hand", () => {
    const receipt = { avgCostPaisa: 9999, receivedMilli: 5000, receivedValuePaisa: 25_000 };
    expect(weightedAverageCost({ ...receipt, onHandMilli: 0 })).toBe(5000);
    expect(weightedAverageCost({ ...receipt, onHandMilli: -3000 })).toBe(5000);
  });

  it("rounds half-up and refuses empty receipts", () => {
    // (1 × 1 + 0) / 2 units = 0.5 paisa → 1
    expect(
      weightedAverageCost({
        onHandMilli: 1000,
        avgCostPaisa: 1,
        receivedMilli: 1000,
        receivedValuePaisa: 0,
      }),
    ).toBe(1);
    expect(() =>
      weightedAverageCost({
        onHandMilli: 0,
        avgCostPaisa: 0,
        receivedMilli: 0,
        receivedValuePaisa: 0,
      }),
    ).toThrow(RangeError);
  });

  it("measures cost changes in basis points", () => {
    expect(costChangeBp(10_000, 11_000)).toBe(1000);
    expect(costChangeBp(10_000, 9000)).toBe(-1000);
    expect(costChangeBp(null, 9000)).toBeNull();
    expect(costChangeBp(0, 9000)).toBeNull();
  });
});

describe("FEFO (docs/07 §7.4)", () => {
  const batches = [
    { batchId: "c", expiryDate: null, receivedAt: "2026-01-01T00:00:00Z", qtyMilli: 5000 },
    { batchId: "b", expiryDate: "2026-12-31", receivedAt: "2026-02-01T00:00:00Z", qtyMilli: 3000 },
    { batchId: "a", expiryDate: "2026-12-15", receivedAt: "2026-03-01T00:00:00Z", qtyMilli: 2000 },
    { batchId: "x", expiryDate: "2026-11-01", receivedAt: "2025-12-01T00:00:00Z", qtyMilli: 9000 },
    { batchId: "z", expiryDate: "2026-12-15", receivedAt: "2026-04-01T00:00:00Z", qtyMilli: 0 },
  ];

  it("takes the earliest expiry first, skips expired and empty batches, undated last", () => {
    const result = allocateFefo(batches, 6000, { today: "2026-11-29" });
    expect(result.allocations).toEqual([
      { batchId: "a", qtyMilli: 2000 },
      { batchId: "b", qtyMilli: 3000 },
      { batchId: "c", qtyMilli: 1000 },
    ]);
    expect(result.shortMilli).toBe(0);
  });

  it("reports what the batches cannot cover", () => {
    expect(allocateFefo(batches, 12_000, { today: "2026-11-29" }).shortMilli).toBe(2000);
  });

  it("uses expired batches only when allowed, oldest first", () => {
    const result = allocateFefo(batches, 1000, { today: "2026-11-29", allowExpired: true });
    expect(result.allocations).toEqual([{ batchId: "x", qtyMilli: 1000 }]);
  });

  it("breaks expiry ties by receipt time", () => {
    const tied = [
      {
        batchId: "late",
        expiryDate: "2027-01-01",
        receivedAt: "2026-06-01T00:00:00Z",
        qtyMilli: 1000,
      },
      {
        batchId: "early",
        expiryDate: "2027-01-01",
        receivedAt: "2026-05-01T00:00:00Z",
        qtyMilli: 1000,
      },
    ];
    expect(allocateFefo(tied, 1000, { today: "2026-11-29" }).allocations[0]?.batchId).toBe("early");
  });

  it("treats a batch as sellable on its expiry date", () => {
    expect(isExpired("2026-11-29", "2026-11-29")).toBe(false);
    expect(isExpired("2026-11-28", "2026-11-29")).toBe(true);
    expect(isExpired(null, "2026-11-29")).toBe(false);
    expect(() => allocateFefo(batches, 0, { today: "2026-11-29" })).toThrow(RangeError);
  });
});

describe("value splits", () => {
  it("spreads an invoice discount by line value, exactly", () => {
    const parts = spreadOverLines(1000, [
      { valuePaisa: 3000, qtyMilli: 1000 },
      { valuePaisa: 7000, qtyMilli: 1000 },
      { valuePaisa: 0, qtyMilli: 5000 },
    ]);
    expect(parts).toEqual([300, 700, 0]);
    const odd = spreadOverLines(100, [
      { valuePaisa: 1, qtyMilli: 1 },
      { valuePaisa: 1, qtyMilli: 1 },
      { valuePaisa: 1, qtyMilli: 1 },
    ]);
    expect(odd.reduce((sum, part) => sum + part, 0)).toBe(100);
  });

  it("falls back to quantities when no line has a value", () => {
    expect(
      spreadOverLines(500, [
        { valuePaisa: 0, qtyMilli: 1000 },
        { valuePaisa: 0, qtyMilli: 4000 },
      ]),
    ).toEqual([100, 400]);
    expect(spreadOverLines(500, [])).toEqual([]);
  });

  it("moves the whole repack input value to the outputs and measures wastage (CAT-10)", () => {
    // 50 kg sack worth ৳4,000 → 40 × 1 kg packs and 16 × 500 g packs, 2 kg lost.
    const split = repackSplit({
      inputQtyMilli: 50_000,
      inputValuePaisa: 400_000,
      outputs: [
        { qtyMilli: 40_000, contentMilli: 1000 },
        { qtyMilli: 16_000, contentMilli: 500 },
      ],
    });
    expect(split.consumedMilli).toEqual([40_000, 8000]);
    expect(split.wastageMilli).toBe(2000);
    expect(split.values).toEqual([333_333, 66_667]);
    expect(split.values.reduce((sum, value) => sum + value, 0)).toBe(400_000);
  });

  it("refuses outputs larger than the input", () => {
    expect(() =>
      repackSplit({
        inputQtyMilli: 1000,
        inputValuePaisa: 100,
        outputs: [{ qtyMilli: 2000, contentMilli: 1000 }],
      }),
    ).toThrow(RangeError);
  });
});

describe("roundOrderQty (PUR-10)", () => {
  it("rounds up to whole packs and raises to the minimum order", () => {
    const carton = { minOrderMilli: null, packMilli: 12_000 };
    expect(roundOrderQty(10_000, carton)).toBe(12_000);
    expect(roundOrderQty(12_000, carton)).toBe(12_000);
    expect(roundOrderQty(13_000, carton)).toBe(24_000);
    // A minimum of 30 pieces in cartons of 12 means 36.
    expect(roundOrderQty(5000, { minOrderMilli: 30_000, packMilli: 12_000 })).toBe(36_000);
    expect(roundOrderQty(40_000, { minOrderMilli: 30_000, packMilli: 12_000 })).toBe(48_000);
    expect(roundOrderQty(2500, { minOrderMilli: 5000, packMilli: null })).toBe(5000);
    expect(roundOrderQty(7250, { minOrderMilli: null, packMilli: null })).toBe(7250);
    expect(() => roundOrderQty(0, carton)).toThrow(RangeError);
  });
});

describe("packs (CAT-05)", () => {
  it("converts packs to base units and back", () => {
    expect(packsToBase(2000, 12_000)).toBe(24_000); // 2 cartons of 12
    expect(packsToBase(1500, 25_000)).toBe(37_500); // 1.5 sacks of 25 kg
    expect(() => packsToBase(1000, 0)).toThrow(RangeError);
    expect(wholePacksOf(24_000, 12_000)).toBe(2000);
    expect(wholePacksOf(30_000, 12_000)).toBeNull();
    expect(wholePacksOf(12_000, 0)).toBeNull();
  });
});
