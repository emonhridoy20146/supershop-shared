import { describe, expect, it } from "vitest";
import {
  DEFAULT_DOCUMENT_PREFIXES,
  DOCUMENT_TYPE_LABELS,
  DOCUMENT_TYPES,
  formatDocumentNumber,
  isTerminalDocumentType,
  SERIES_PREFIX_PATTERN,
} from "./numbering";

describe("formatDocumentNumber", () => {
  it("formats invoice numbers per terminal as in the business rules", () => {
    expect(
      formatDocumentNumber({
        prefix: "",
        branchCode: "MN",
        terminalCode: "C1",
        businessDate: "2026-12-05",
        number: 482,
        padding: 6,
      }),
    ).toBe("MN-C1-2612-000482");
  });

  it("formats branch series with their prefix", () => {
    expect(
      formatDocumentNumber({
        prefix: "PO",
        branchCode: "MN",
        businessDate: "2026-12-31",
        number: 12,
        padding: 6,
      }),
    ).toBe("PO-MN-2612-000012");
  });

  it("never truncates a number longer than the padding", () => {
    expect(
      formatDocumentNumber({
        prefix: "GRN",
        branchCode: "AB",
        terminalCode: null,
        businessDate: "2027-01-01",
        number: 12_345_678,
        padding: 6,
      }),
    ).toBe("GRN-AB-2701-12345678");
  });

  it("carries the fiscal year in place of the month when given (ORG-16)", () => {
    expect(
      formatDocumentNumber({
        prefix: "",
        branchCode: "MN",
        terminalCode: "C1",
        businessDate: "2027-06-30",
        fiscalYear: "2627",
        number: 1,
        padding: 6,
      }),
    ).toBe("MN-C1-2627-000001");
    expect(
      formatDocumentNumber({
        prefix: "SR",
        branchCode: "MN",
        businessDate: "2026-07-01",
        fiscalYear: "2627",
        number: 7,
        padding: 4,
      }),
    ).toBe("SR-MN-2627-0007");
  });

  it("rejects a malformed fiscal year code", () => {
    const base = {
      prefix: "",
      branchCode: "MN",
      businessDate: "2026-12-05",
      padding: 6,
      number: 1,
    };
    expect(() => formatDocumentNumber({ ...base, fiscalYear: "26-27" })).toThrow(RangeError);
    expect(() => formatDocumentNumber({ ...base, fiscalYear: "" })).toThrow(RangeError);
  });

  it("rejects invalid numbers, prefixes and dates", () => {
    const base = { prefix: "", branchCode: "MN", businessDate: "2026-12-05", padding: 6 };
    expect(() => formatDocumentNumber({ ...base, number: 0 })).toThrow(RangeError);
    expect(() => formatDocumentNumber({ ...base, number: 1.5 })).toThrow(RangeError);
    expect(() => formatDocumentNumber({ ...base, prefix: "po", number: 1 })).toThrow(RangeError);
    expect(() => formatDocumentNumber({ ...base, businessDate: "2026-02-30", number: 1 })).toThrow(
      RangeError,
    );
  });
});

describe("document types", () => {
  it("have a label and a valid default prefix each", () => {
    for (const type of DOCUMENT_TYPES) {
      expect(DOCUMENT_TYPE_LABELS[type].length).toBeGreaterThan(0);
      expect(DEFAULT_DOCUMENT_PREFIXES[type]).toMatch(SERIES_PREFIX_PATTERN);
    }
  });

  it("number only invoices per terminal", () => {
    expect(isTerminalDocumentType("sale")).toBe(true);
    expect(isTerminalDocumentType("sale_return")).toBe(false);
    expect(isTerminalDocumentType("purchase_order")).toBe(false);
  });
});
