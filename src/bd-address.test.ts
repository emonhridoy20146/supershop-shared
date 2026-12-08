import { describe, expect, it } from "vitest";
import {
  BD_DISTRICTS,
  BD_DIVISION_NAMES,
  canonicalDistrict,
  canonicalDivision,
  divisionOfDistrict,
  formatBdAddress,
} from "./bd-address";

describe("Bangladesh divisions and districts (ONL-35)", () => {
  it("lists 8 divisions and 64 districts, each once", () => {
    expect(BD_DIVISION_NAMES).toHaveLength(8);
    expect(BD_DISTRICTS).toHaveLength(64);
    expect(new Set(BD_DISTRICTS).size).toBe(64);
    expect(divisionOfDistrict("Tangail")).toBe("Dhaka");
    expect(divisionOfDistrict("Bogura")).toBe("Rajshahi");
    expect(divisionOfDistrict("Atlantis")).toBeNull();
  });
  it("formats one line", () => {
    expect(
      formatBdAddress({
        line: "House 4, Road 2",
        area: "College Road",
        upazila: "Tangail Sadar",
        district: "Tangail",
        postcode: "1900",
        landmark: "the mosque",
      }),
    ).toBe("House 4, Road 2, College Road, Tangail Sadar, Tangail 1900 (near the mosque)");
  });
});

describe("place spellings from map services (INT-15, D-216)", () => {
  it("maps older and alternative spellings to the official names", () => {
    expect(canonicalDistrict("Bogra")).toBe("Bogura");
    expect(canonicalDistrict("CHITTAGONG District")).toBe("Chattogram");
    expect(canonicalDistrict("coxs-bazar")).toBe("Cox's Bazar");
    expect(canonicalDistrict("Chapainawabganj")).toBe("Chapai Nawabganj");
    expect(canonicalDistrict("Dhaka")).toBe("Dhaka");
    expect(canonicalDistrict("Gotham")).toBeNull();
    expect(canonicalDistrict(null)).toBeNull();
    expect(canonicalDivision("Chittagong Division")).toBe("Chattogram");
    expect(canonicalDivision("barisal")).toBe("Barishal");
    expect(canonicalDivision("Bogra")).toBeNull();
    // Every official name maps to itself.
    expect(BD_DISTRICTS.every((name) => canonicalDistrict(name) === name)).toBe(true);
  });
});
