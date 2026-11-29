import { describe, expect, it } from "vitest";
import {
  barcodeLookupKeys,
  DEFAULT_SCALE_BARCODE_FORMAT,
  gtinCheckDigit,
  gtinKind,
  inHouseEan13,
  INHOUSE_BARCODE_PREFIX,
  isInHouseBarcode,
  looksLikeGtin,
  normalizeScannedCode,
  packScanQtyMilli,
  parseScaleBarcode,
  qtyFromLabelPrice,
  scaleBarcode,
  scaleCodeOf,
  scaleFormatOf,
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

describe("scan clean-up and lookup keys", () => {
  it("drops spaces, line breaks and the AIM symbology identifier", () => {
    expect(normalizeScannedCode(" ]E04006381333931\r\n")).toBe("4006381333931");
    expect(normalizeScannedCode("ABC-12")).toBe("ABC-12");
  });

  it("looks a UPC-A up as its EAN-13 form and the other way round", () => {
    expect(barcodeLookupKeys("036000291452")).toEqual(["036000291452", "0036000291452"]);
    expect(barcodeLookupKeys("0036000291452")).toEqual(["0036000291452", "036000291452"]);
    expect(barcodeLookupKeys("09501101530003")).toEqual(["09501101530003", "9501101530003"]);
    expect(barcodeLookupKeys("SKU-1")).toEqual(["SKU-1"]);
  });
});

describe("pack barcodes (docs/07 §2.3)", () => {
  it("multiplies the pack quantity", () => {
    expect(packScanQtyMilli(12_000)).toBe(12_000);
    expect(packScanQtyMilli(12_000, 3)).toBe(36_000);
    expect(() => packScanQtyMilli(0)).toThrow(RangeError);
    expect(() => packScanQtyMilli(1000, 0)).toThrow(RangeError);
  });
});

describe("scale labels (CAT-06, docs/07 §2.4)", () => {
  it("reads a weight-embedded label with the default prefix 2", () => {
    expect(parseScaleBarcode("2012345012509")).toEqual({
      code: "2012345012509",
      format: DEFAULT_SCALE_BARCODE_FORMAT,
      scaleCode: "12345",
      valueKind: "weight",
      qtyMilli: 1250,
      pricePaisa: null,
    });
  });

  it("reads price-embedded labels and picks the longest matching prefix", () => {
    const formats = [
      { prefix: "2", valueKind: "weight" as const },
      { prefix: "25", valueKind: "price" as const },
    ];
    expect(parseScaleBarcode("2512345050001", formats)).toMatchObject({
      scaleCode: "12345",
      valueKind: "price",
      qtyMilli: null,
      pricePaisa: 5000,
    });
    expect(parseScaleBarcode("2212345012503", formats)?.valueKind).toBe("weight");
    expect(scaleFormatOf("4006381333931", formats)).toBeNull();
  });

  it("refuses codes that are not valid labels", () => {
    expect(parseScaleBarcode("2012345012508")).toBeNull(); // wrong check digit
    expect(parseScaleBarcode("4006381333931")).toBeNull(); // another prefix
    expect(parseScaleBarcode("201234501250")).toBeNull(); // 12 digits
    expect(() =>
      parseScaleBarcode("2012345012509", [{ prefix: "2x", valueKind: "weight" }]),
    ).toThrow(RangeError);
  });

  it("derives the quantity of a price label from the unit price, half-up", () => {
    expect(qtyFromLabelPrice(5000, 12_000)).toBe(417); // ৳50 at ৳120/kg = 0.4167 kg
    expect(qtyFromLabelPrice(6000, 12_000)).toBe(500);
    expect(() => qtyFromLabelPrice(5000, 0)).toThrow(RangeError);
  });

  it("builds labels that read back the same", () => {
    expect(scaleBarcode({ scaleCode: "12345", value: 1250 })).toBe("2012345012509");
    const format = { prefix: "25", valueKind: "price" as const };
    const code = scaleBarcode({ format, scaleCode: scaleCodeOf(12_345), value: 5000 });
    expect(code).toBe("2512345050001");
    expect(parseScaleBarcode(code, [format])?.pricePaisa).toBe(5000);
    expect(scaleCodeOf(7)).toBe("00007");
    expect(() => scaleBarcode({ scaleCode: "1234", value: 1 })).toThrow(RangeError);
    expect(() => scaleBarcode({ scaleCode: "12345", value: 100_000 })).toThrow(RangeError);
  });
});
