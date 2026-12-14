import { describe, expect, it } from "vitest";
import { formatPercentChangeBp, formatSignedPercentBp } from "./percent";

describe("signed percentages", () => {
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

  it("refuses what is not a whole number of basis points", () => {
    expect(() => formatSignedPercentBp(1.5)).toThrow(RangeError);
    expect(() => formatPercentChangeBp(Number.NaN)).toThrow(RangeError);
  });
});
