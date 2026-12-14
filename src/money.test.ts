import { describe, expect, it } from "vitest";
import {
  savingBelowMrpBp,
  ceilToStep,
  formatPercentBp,
  formatPercentChangeBp,
  formatSignedPercentBp,
  formatTakaPlain,
  allocate,
  formatBDT,
  formatQty,
  lineAmount,
  milliQty,
  paisa,
  parsePercentBp,
  parseQty,
  parseTaka,
  percentOf,
  roundCash,
  subtractPaisa,
  vatFromInclusive,
} from "./money";

describe("parseTaka", () => {
  it("parses whole and fractional taka", () => {
    expect(parseTaka("1250")).toBe(125000);
    expect(parseTaka("12.5")).toBe(1250);
    expect(parseTaka("৳1,25,000.50")).toBe(12500050);
    expect(parseTaka("-10.05")).toBe(-1005);
  });
  it("rejects garbage and sub-paisa precision", () => {
    expect(() => parseTaka("12.345")).toThrow(RangeError);
    expect(() => parseTaka("abc")).toThrow(RangeError);
    expect(() => parseTaka("")).toThrow(RangeError);
  });
});

describe("lineAmount", () => {
  it("multiplies price by quantity exactly", () => {
    expect(lineAmount(paisa(8500), parseQty("3"))).toBe(25500);
  });
  it("rounds weighed goods half-up to a paisa", () => {
    // ৳72.00/kg × 1.235 kg = ৳88.92
    expect(lineAmount(paisa(7200), parseQty("1.235"))).toBe(8892);
    // ৳33.33/kg × 0.335 kg = 11.16555 → ৳11.17
    expect(lineAmount(paisa(3333), parseQty("0.335"))).toBe(1117);
  });
  it("handles returns (negative quantity) symmetrically", () => {
    expect(lineAmount(paisa(3333), milliQty(-335))).toBe(-1117);
  });
});

describe("percentOf", () => {
  it("computes percentage discounts in basis points", () => {
    expect(percentOf(paisa(10000), 750)).toBe(750);
    expect(percentOf(paisa(999), 1000)).toBe(100);
  });
});

describe("vatFromInclusive", () => {
  it("extracts 15% VAT from an inclusive price", () => {
    expect(vatFromInclusive(paisa(11500), 1500)).toBe(1500);
  });
  it("extracts 7.5% VAT from an inclusive price", () => {
    expect(vatFromInclusive(paisa(10750), 750)).toBe(750);
  });
  it("is zero for exempt goods", () => {
    expect(vatFromInclusive(paisa(10000), 0)).toBe(0);
  });
});

describe("roundCash", () => {
  it("rounds to the nearest taka and reports the adjustment", () => {
    expect(roundCash(paisa(12349))).toEqual({ rounded: 12300, adjustment: -49 });
    expect(roundCash(paisa(12350))).toEqual({ rounded: 12400, adjustment: 50 });
    expect(roundCash(paisa(12300))).toEqual({ rounded: 12300, adjustment: 0 });
  });
});

describe("allocate", () => {
  it("always sums to the original amount", () => {
    const parts = allocate(paisa(1000), [1, 1, 1]);
    expect(parts).toEqual([334, 333, 333]);
    expect(parts.reduce((a, b) => a + b, 0)).toBe(1000);
  });
  it("spreads a bill discount across lines by value", () => {
    expect(allocate(paisa(500), [3000, 1000, 6000])).toEqual([150, 50, 300]);
  });
  it("handles negative amounts", () => {
    expect(allocate(paisa(-100), [1, 2])).toEqual([-33, -67]);
  });
});

describe("formatting", () => {
  it("formats BDT with Bangladeshi grouping", () => {
    expect(formatBDT(paisa(12500050))).toBe("৳1,25,000.50");
    expect(formatBDT(paisa(1234567890))).toBe("৳1,23,45,678.90");
    expect(formatBDT(paisa(5))).toBe("৳0.05");
    expect(formatBDT(paisa(-150000))).toBe("-৳1,500.00");
    expect(formatBDT(paisa(100), { symbol: false })).toBe("1.00");
  });
  it("formats quantities", () => {
    expect(formatQty(parseQty("2"))).toBe("2");
    expect(formatQty(parseQty("1.25"))).toBe("1.250");
  });
});

describe("parsePercentBp", () => {
  it("turns percentages into basis points", () => {
    expect(parsePercentBp("15")).toBe(1500);
    expect(parsePercentBp("7.5")).toBe(750);
    expect(parsePercentBp(" 7.50% ")).toBe(750);
    expect(parsePercentBp("0")).toBe(0);
    expect(parsePercentBp("100")).toBe(10_000);
  });

  it("rejects anything else", () => {
    for (const bad of ["", "abc", "7.555", "-5", "101", "1,5"]) {
      expect(() => parsePercentBp(bad), bad).toThrow(RangeError);
    }
  });
});

describe("subtractPaisa", () => {
  it("subtracts whole paisa, below zero and with negative amounts", () => {
    expect(subtractPaisa(paisa(10_050), paisa(2_025))).toBe(8_025);
    expect(subtractPaisa(paisa(500), paisa(500))).toBe(0);
    expect(subtractPaisa(paisa(0), paisa(1))).toBe(-1);
    expect(subtractPaisa(paisa(-300), paisa(-1_000))).toBe(700);
    expect(Object.is(subtractPaisa(paisa(0), paisa(0)), -0)).toBe(false);
  });

  it("refuses a result outside the safe integer range", () => {
    expect(() =>
      subtractPaisa(paisa(-Number.MAX_SAFE_INTEGER), paisa(Number.MAX_SAFE_INTEGER)),
    ).toThrow();
  });
});

describe("data-file formats", () => {
  it("writes taka the way parseTaka reads it back", () => {
    for (const value of [0, 5, 50, 12_550, 12_500_050, -12_550, 9_007_199_254_740_991]) {
      expect(parseTaka(formatTakaPlain(paisa(value)))).toBe(value);
    }
    expect(formatTakaPlain(paisa(12_500_050))).toBe("125000.50");
    expect(formatTakaPlain(paisa(-5))).toBe("-0.05");
  });

  it("writes basis points the way parsePercentBp reads them back", () => {
    expect(formatPercentBp(1500)).toBe("15");
    expect(formatPercentBp(750)).toBe("7.5");
    expect(formatPercentBp(725)).toBe("7.25");
    expect(formatPercentBp(5)).toBe("0.05");
    for (let bp = 0; bp <= 10_000; bp += 1) expect(parsePercentBp(formatPercentBp(bp))).toBe(bp);
    expect(() => formatPercentBp(-1)).toThrow(RangeError);
  });

  it("writes a value that may be negative with a plain minus (margins, CSV cells)", () => {
    expect(formatSignedPercentBp(-450)).toBe("-4.5");
    expect(formatSignedPercentBp(450)).toBe("4.5");
    expect(formatSignedPercentBp(0)).toBe("0");
    expect(formatSignedPercentBp(-5)).toBe("-0.05");
  });

  it("writes a change with its direction, never dropping the sign", () => {
    expect(formatPercentChangeBp(-450)).toBe("\u22124.5%");
    expect(formatPercentChangeBp(450)).toBe("+4.5%");
    expect(formatPercentChangeBp(0)).toBe("0%");
    expect(formatPercentChangeBp(-12_000)).toBe("\u2212120%");
  });
});

describe("ceilToStep", () => {
  it("goes up to the next multiple and keeps exact multiples", () => {
    expect(ceilToStep(paisa(42_050), 5000)).toBe(45_000);
    expect(ceilToStep(paisa(42_050), 100_000)).toBe(100_000);
    expect(ceilToStep(paisa(45_000), 5000)).toBe(45_000);
    expect(ceilToStep(paisa(1), 100)).toBe(100);
  });

  it("gives zero for nothing due and refuses a bad step", () => {
    expect(ceilToStep(paisa(0), 5000)).toBe(0);
    expect(ceilToStep(paisa(-300), 5000)).toBe(0);
    expect(() => ceilToStep(paisa(100), 0)).toThrow(RangeError);
  });
});

describe("savingBelowMrpBp", () => {
  it("gives the saving below the MRP, rounded down", () => {
    expect(savingBelowMrpBp(paisa(9000), paisa(10_000))).toBe(1000);
    // Rounded down: 1 paisa below ৳300 is 0.0033 %, so 0; 1 paisa below ৳3 is 0.33 %.
    expect(savingBelowMrpBp(paisa(29_999), paisa(30_000))).toBe(0);
    expect(savingBelowMrpBp(paisa(8710), paisa(10_000))).toBe(1290);
    expect(savingBelowMrpBp(paisa(299), paisa(300))).toBe(33);
  });

  it("is 0 without an MRP or when the price is not below it", () => {
    expect(savingBelowMrpBp(paisa(5000), null)).toBe(0);
    expect(savingBelowMrpBp(paisa(5000), paisa(5000))).toBe(0);
    expect(savingBelowMrpBp(paisa(6000), paisa(5000))).toBe(0);
  });
});
