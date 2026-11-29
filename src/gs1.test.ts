import { describe, expect, it } from "vitest";
import {
  gs1Date,
  GS1_SEPARATOR,
  parseGs1,
  parseGs1DigitalLink,
  parseGs1ElementString,
} from "./gs1";

const GTIN = "09501101530003";

describe("GS1 element strings (CAT-24)", () => {
  it("reads GTIN, expiry, batch and serial from a DataMatrix scan", () => {
    const data = parseGs1ElementString(`]d201${GTIN}17270131` + `10AB12${GS1_SEPARATOR}21XYZ9`);
    expect(data).toMatchObject({
      gtin: GTIN,
      expiryDate: "2027-01-31",
      batch: "AB12",
      serial: "XYZ9",
      netWeightMilli: null,
      pricePaisa: null,
    });
    expect(data?.fields).toEqual({ "01": GTIN, "17": "270131", "10": "AB12", "21": "XYZ9" });
  });

  it("reads net weight (310n) and price (392n) from fresh-food labels", () => {
    expect(parseGs1ElementString(`]C101${GTIN}3103001250`)?.netWeightMilli).toBe(1250);
    expect(parseGs1ElementString(`]C101${GTIN}3102000125`)?.netWeightMilli).toBe(1250);
    expect(parseGs1ElementString(`]C101${GTIN}3922${"12550"}`)?.pricePaisa).toBe(12_550);
    expect(parseGs1ElementString(`]C101${GTIN}3921${"1255"}`)?.pricePaisa).toBe(12_550);
  });

  it("reads the human-readable form and day 00 as the month's last day", () => {
    expect(parseGs1ElementString(`(01)${GTIN}(17)280200(10)LOT 7`)).toMatchObject({
      gtin: GTIN,
      expiryDate: "2028-02-29",
      batch: "LOT 7",
    });
    expect(gs1Date("261301")).toBeNull();
    expect(gs1Date("260231")).toBeNull();
  });

  it("does not take an ordinary barcode or broken data for GS1", () => {
    expect(parseGs1ElementString("4006381333931")).toBeNull();
    expect(parseGs1ElementString(`01${GTIN}172701311`)).toBeNull();
    expect(parseGs1ElementString(`]d201${GTIN.slice(0, 10)}`)).toBeNull();
    expect(parseGs1ElementString(`]d2${"88"}123`)).toBeNull();
  });
});

describe("GS1 Digital Link", () => {
  it("reads path and query identifiers on any domain", () => {
    expect(parseGs1DigitalLink(`https://id.gs1.org/01/${GTIN}/10/AB%2012?17=270131`)).toMatchObject(
      {
        gtin: GTIN,
        batch: "AB 12",
        expiryDate: "2027-01-31",
      },
    );
    expect(parseGs1DigitalLink("https://brand.example/p/01/9501101530003/21/S1")).toMatchObject({
      gtin: GTIN,
      serial: "S1",
    });
    expect(parseGs1DigitalLink("https://example.com/products/42")).toBeNull();
    expect(parseGs1(`https://id.gs1.org/01/${GTIN}`)?.gtin).toBe(GTIN);
    expect(parseGs1(`]Q301${GTIN}`)?.gtin).toBe(GTIN);
  });
});
