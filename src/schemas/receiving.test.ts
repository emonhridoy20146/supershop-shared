import { describe, expect, it } from "vitest";
import { labelCheckBodySchema, labelIssues } from "./receiving";

type Product = Parameters<typeof labelIssues>[0]["product"];
type Label = Parameters<typeof labelIssues>[0]["label"];

const product: Product = {
  mrpPaisa: 12_000,
  pricePaisa: 11_500,
  trackExpiry: true,
  bstiLicenceNo: "BSTI-1234",
  bfsaNo: null,
  bfsaValidUntil: null,
};
const good: Label = {
  mrpPaisa: 12_000,
  mfgDate: "2026-11-01",
  expiryDate: "2027-05-01",
  bstiNo: "bsti 1234",
  bfsaNo: null,
};
const check = (label: Partial<Label>, override: Partial<Product> = {}) =>
  labelIssues({
    label: { ...good, ...label },
    product: { ...product, ...override },
    today: "2026-12-03",
    minDaysToExpiry: 30,
  });

describe("label checks at receiving (PUR-12)", () => {
  it("passes a label that matches the master", () => {
    expect(check({})).toEqual([]);
  });

  it("flags MRP, dates and registration problems", () => {
    expect(check({ mrpPaisa: null })).toEqual(["mrp_missing"]);
    expect(check({ mrpPaisa: 11_000 })).toEqual(["mrp_mismatch", "price_above_mrp"]);
    expect(check({ expiryDate: null })).toEqual(["expiry_missing"]);
    expect(check({ expiryDate: "2026-12-03" })).toEqual(["expired"]);
    expect(check({ expiryDate: "2026-12-20" })).toEqual(["short_dated"]);
    expect(check({ mfgDate: "2026-12-10" })).toEqual(["mfg_in_future"]);
    expect(check({ mfgDate: "2027-06-01" })).toEqual(["mfg_in_future", "mfg_after_expiry"]);
    expect(check({ bstiNo: null })).toEqual(["bsti_missing"]);
    expect(check({ bstiNo: "BSTI-9999" })).toEqual(["bsti_mismatch"]);
    expect(check({ bfsaNo: "F-1" }, { bfsaNo: "F-2", bfsaValidUntil: "2026-12-01" })).toEqual([
      "bfsa_mismatch",
      "bfsa_registration_expired",
    ]);
    expect(check({}, { bfsaNo: "F-2", bfsaValidUntil: "2027-01-01" })).toEqual(["bfsa_missing"]);
  });

  it("ignores what the product does not need", () => {
    expect(
      check(
        { mrpPaisa: null, expiryDate: null, mfgDate: null, bstiNo: null },
        { mrpPaisa: null, trackExpiry: false, bstiLicenceNo: null },
      ),
    ).toEqual([]);
    expect(labelCheckBodySchema.parse({})).toMatchObject({ mrpPaisa: null, note: null });
  });
});
