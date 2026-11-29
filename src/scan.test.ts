import { describe, expect, it } from "vitest";
import { scaleBarcode } from "./barcode";
import { GS1_SEPARATOR } from "./gs1";
import { gtinCandidates, resolveScan, type ScanLookup } from "./scan";

const barcodes: Record<string, { variantId: string; packQtyMilli: number }> = {
  "4006381333931": { variantId: "soap", packQtyMilli: 1000 },
  "9501101530003": { variantId: "soap", packQtyMilli: 12_000 },
  "0036000291452": { variantId: "chips", packQtyMilli: 1000 },
  "2012345012509": { variantId: "registered-2x", packQtyMilli: 1000 },
};
const scaleCodes: Record<
  string,
  { variantId: string; saleType: "piece" | "weight"; unitPricePaisa: number }
> = {
  "11111": { variantId: "fish", saleType: "weight", unitPricePaisa: 12_000 },
  "22222": { variantId: "bread", saleType: "piece", unitPricePaisa: 5000 },
};
const lookup: ScanLookup = {
  findBarcode: (code) => barcodes[code] ?? null,
  findScaleCode: (code) => scaleCodes[code] ?? null,
};

describe("resolveScan", () => {
  it("finds registered barcodes, multiplying pack barcodes", () => {
    expect(resolveScan("4006381333931\r\n", lookup)).toEqual({
      kind: "barcode",
      code: "4006381333931",
      variantId: "soap",
      qtyMilli: 1000,
    });
    expect(resolveScan("9501101530003", lookup, { times: 2 })).toMatchObject({
      variantId: "soap",
      qtyMilli: 24_000,
    });
    expect(resolveScan("036000291452", lookup)).toMatchObject({ variantId: "chips" });
    // A registered code wins over the scale-label reading.
    expect(resolveScan("2012345012509", lookup)).toMatchObject({
      kind: "barcode",
      variantId: "registered-2x",
    });
  });

  it("reads weight and price scale labels", () => {
    expect(resolveScan(scaleBarcode({ scaleCode: "11111", value: 750 }), lookup)).toMatchObject({
      kind: "scale",
      variantId: "fish",
      qtyMilli: 750,
      labelPricePaisa: null,
    });
    const priceFormat = { prefix: "2", valueKind: "price" as const };
    const label = scaleBarcode({ format: priceFormat, scaleCode: "11111", value: 5000 });
    expect(resolveScan(label, lookup, { scaleFormats: [priceFormat] })).toMatchObject({
      kind: "scale",
      qtyMilli: 417,
      labelPricePaisa: 5000,
    });
    const bread = scaleBarcode({ format: priceFormat, scaleCode: "22222", value: 10_000 });
    expect(resolveScan(bread, lookup, { scaleFormats: [priceFormat] })).toMatchObject({
      qtyMilli: 2000,
    });
  });

  it("explains labels it cannot use", () => {
    expect(resolveScan(scaleBarcode({ scaleCode: "99999", value: 100 }), lookup)).toMatchObject({
      kind: "unknown",
      reason: "scale_code_unknown",
    });
    expect(resolveScan(scaleBarcode({ scaleCode: "22222", value: 100 }), lookup)).toMatchObject({
      reason: "scale_unit_mismatch",
    });
    expect(resolveScan("1234567890128", lookup)).toEqual({
      kind: "unknown",
      code: "1234567890128",
      reason: "not_found",
    });
  });

  it("reads GS1 2D codes with batch, expiry and weight", () => {
    const scan = `]d2${"01"}09501101530003${"17"}270131${"10"}B7${GS1_SEPARATOR}${"3103"}001250`;
    expect(resolveScan(scan, lookup)).toMatchObject({
      kind: "gs1",
      variantId: "soap",
      qtyMilli: 1250,
      batch: "B7",
      expiryDate: "2027-01-31",
    });
    expect(resolveScan("]d20100000000000001", lookup)).toMatchObject({
      kind: "unknown",
      reason: "gtin_unknown",
    });
    expect(gtinCandidates("00000096385074")).toEqual([
      "00000096385074",
      "0000096385074",
      "000096385074",
      "96385074",
    ]);
  });
});
