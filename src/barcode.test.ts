import { describe, expect, it } from "vitest";
import {
  gtinCheckDigit,
  gtinKind,
  inHouseEan13,
  INHOUSE_BARCODE_PREFIX,
  isInHouseBarcode,
  looksLikeGtin,
} from "./barcode";

describe("GTIN check digits", () => {
  it("computes the GS1 mod-10 digit", () => {
    expect(gtinCheckDigit("400638133393")).toBe(1); // 4006381333931
    expect(gtinCheckDigit("9638507")).toBe(4); // EAN-8 96385074
    expect(gtinCheckDigit("03600029145")).toBe(2); // UPC-A 036000291452
    expect(() => gtinCheckDigit("12a")).toThrow(RangeError);
  });

  it("recognises valid EAN-13, EAN-8 and UPC-A codes", () => {
    expect(gtinKind("4006381333931")).toBe("ean13");
    expect(gtinKind("96385074")).toBe("ean8");
    expect(gtinKind("036000291452")).toBe("upca");
    expect(gtinKind("4006381333932")).toBeNull();
    expect(gtinKind("ABC123")).toBeNull();
    expect(gtinKind("12345")).toBeNull();
    expect(looksLikeGtin("4006381333932")).toBe(true);
    expect(looksLikeGtin("SKU-1")).toBe(false);
  });
});

describe("in-house EAN-13", () => {
  it("uses the restricted-circulation prefix and a valid check digit", () => {
    const code = inHouseEan13(1);
    expect(code).toHaveLength(13);
    expect(code.startsWith(INHOUSE_BARCODE_PREFIX)).toBe(true);
    expect(code.slice(0, 12)).toBe("040000000001");
    expect(gtinKind(code)).toBe("ean13");
    expect(isInHouseBarcode(code)).toBe(true);
    expect(isInHouseBarcode("4006381333931")).toBe(false);
    expect(inHouseEan13(9_999_999_999)).toMatch(/^049999999999\d$/);
  });

  it("refuses numbers outside the range", () => {
    expect(() => inHouseEan13(0)).toThrow(RangeError);
    expect(() => inHouseEan13(10_000_000_000)).toThrow(RangeError);
    expect(() => inHouseEan13(1.5)).toThrow(RangeError);
  });
});
