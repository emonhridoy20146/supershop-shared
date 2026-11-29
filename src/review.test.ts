/** Regressions from the 2026-11 review of the money and costing maths (docs/07 §1, §7). */
import { describe, expect, it } from "vitest";
import { allocateFefo, repackSplit, spreadOverLines, weightedAverageCost } from "./costing";
import { addPaisa, allocate, milliQty, paisa, parseTaka } from "./money";
import { nullableTextSchema, textSchema } from "./schemas/common";

describe("parseTaka", () => {
  it("accepts thousand and lakh grouping", () => {
    expect(parseTaka("1,250.5")).toBe(125050);
    expect(parseTaka("1,25,000")).toBe(12500000);
    expect(parseTaka("৳ 12,345,678.90")).toBe(1234567890);
    expect(parseTaka(" 1250 ")).toBe(125000);
  });

  it("rejects a comma or a space that is not a grouping separator", () => {
    for (const input of ["1,25", "1 2", "12,5", ",125", "1,,250", "1,2500"]) {
      expect(() => parseTaka(input), input).toThrow(RangeError);
    }
  });

  it("never returns negative zero", () => {
    expect(Object.is(parseTaka("-0"), 0)).toBe(true);
    expect(Object.is(parseTaka("-0.00"), 0)).toBe(true);
  });
});

describe("allocate and addPaisa", () => {
  it("returns plain zeros for a negative amount", () => {
    const parts = allocate(paisa(-5), [1, 0]);
    expect(parts).toEqual([-5, 0]);
    expect(Object.is(parts[1], 0)).toBe(true);
  });

  it("adds exactly even when a partial sum passes the safe range", () => {
    const max = paisa(Number.MAX_SAFE_INTEGER);
    expect(addPaisa(max, paisa(2), paisa(-Number.MAX_SAFE_INTEGER))).toBe(2);
  });
});

describe("costing input checks", () => {
  it("refuses a negative average cost", () => {
    expect(() =>
      weightedAverageCost({
        onHandMilli: 1000,
        avgCostPaisa: -1000,
        receivedMilli: 1000,
        receivedValuePaisa: 100,
      }),
    ).toThrow(/average cost/);
  });

  it("spreads nothing as zeros and names a negative line value", () => {
    expect(spreadOverLines(0, [{ valuePaisa: 0, qtyMilli: 0 }])).toEqual([0]);
    expect(() =>
      spreadOverLines(100, [
        { valuePaisa: 500, qtyMilli: 1000 },
        { valuePaisa: -100, qtyMilli: 1000 },
      ]),
    ).toThrow(/line value/);
  });

  it("orders batches of one expiry date by the instant received, whatever the offset", () => {
    const batch = (batchId: string, receivedAt: string) => ({
      batchId,
      expiryDate: "2027-01-01",
      receivedAt,
      qtyMilli: milliQty(1000),
    });
    const { allocations } = allocateFefo(
      [batch("later", "2026-11-01T00:30:00Z"), batch("earlier", "2026-11-01T05:00:00+06:00")],
      1000,
      { today: "2026-11-29" },
    );
    expect(allocations).toEqual([{ batchId: "earlier", qtyMilli: 1000 }]);
  });
});

describe("repackSplit", () => {
  it("rounds the input used once, not per line", () => {
    const split = repackSplit({
      inputQtyMilli: 999,
      inputValuePaisa: 9990,
      outputs: [
        { qtyMilli: 333, contentMilli: 1500 },
        { qtyMilli: 333, contentMilli: 1500 },
      ],
    });
    expect(split.wastageMilli).toBe(0);
    expect(split.consumedMilli.reduce((sum, value) => sum + value, 0)).toBe(999);
    expect(split.values.reduce((sum, value) => sum + value, 0)).toBe(9990);
  });

  it("refuses an output too small to use any input instead of costing it at zero", () => {
    expect(() =>
      repackSplit({
        inputQtyMilli: 1000,
        inputValuePaisa: 1000,
        outputs: [
          { qtyMilli: 1, contentMilli: 400 },
          { qtyMilli: 1000, contentMilli: 900 },
        ],
      }),
    ).toThrow(/too small/);
    expect(() =>
      repackSplit({
        inputQtyMilli: 1000,
        inputValuePaisa: 1000,
        outputs: [{ qtyMilli: 1, contentMilli: 400 }],
      }),
    ).toThrow(/too small/);
  });
});

describe("text fields", () => {
  it("refuse control characters the database cannot store", () => {
    expect(textSchema(50).safeParse("a\u0000b").success).toBe(false);
    expect(nullableTextSchema(50).safeParse("a\u0000b").success).toBe(false);
    expect(textSchema(200).safeParse("Line one\nLine two\tend").success).toBe(true);
  });
});
