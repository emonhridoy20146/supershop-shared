import { describe, expect, it } from "vitest";
import { formatTerminalInvoiceNo, invoiceFiscalYearCode } from "./sync-numbering";
import {
  normalizeRegistrationCode,
  REGISTRATION_CODE_PATTERN,
  syncDocumentSchema,
  syncSigningInput,
} from "./index";

const series = {
  prefix: "INV",
  branchCode: "DH",
  terminalCode: "D1",
  padding: 6,
  fiscalYearStartMonth: 7,
};

describe("desktop invoice numbers (D-252)", () => {
  it("formats like the server's series, per fiscal year", () => {
    expect(formatTerminalInvoiceNo(series, "2026-12-09", 41)).toBe("INV-DH-D1-2627-000041");
    expect(invoiceFiscalYearCode(series, "2027-06-30")).toBe("2627");
    expect(invoiceFiscalYearCode(series, "2027-07-01")).toBe("2728");
    expect(formatTerminalInvoiceNo({ ...series, prefix: "" }, "2027-07-01", 1)).toBe(
      "DH-D1-2728-000001",
    );
  });

  it("refuses a number that is not a positive integer", () => {
    expect(() => formatTerminalInvoiceNo(series, "2026-12-09", 0)).toThrow(RangeError);
  });
});

describe("sync documents", () => {
  it("normalises registration codes", () => {
    expect(normalizeRegistrationCode(" abcd-efgh ")).toBe("ABCDEFGH");
    expect(REGISTRATION_CODE_PATTERN.test("ABCD-EFGH")).toBe(true);
    expect(REGISTRATION_CODE_PATTERN.test("ABCD-EFG0")).toBe(false);
  });

  it("signs the same input whatever the key order", () => {
    const a = syncSigningInput({
      id: "x",
      docType: "pos_events",
      createdAt: "2026-12-09T10:00:00.000Z",
      cashierId: "c",
      payload: { b: 1, a: [2, { d: 3, c: 4 }] },
    });
    const b = syncSigningInput({
      payload: { a: [2, { c: 4, d: 3 }], b: 1 },
      cashierId: "c",
      createdAt: "2026-12-09T10:00:00.000Z",
      docType: "pos_events",
      id: "x",
    });
    expect(a).toBe(b);
  });

  it("parses a document by its type and refuses an unknown type", () => {
    const base = {
      id: "0193a1c2-7b3d-7c4e-8f5a-0b1c2d3e4f50",
      createdAt: "2026-12-09T10:00:00.000Z",
      cashierId: "0193a1c2-7b3d-7c4e-8f5a-0b1c2d3e4f51",
      signature: "a".repeat(64),
    };
    const ok = syncDocumentSchema.safeParse({
      ...base,
      docType: "cash_movement",
      payload: {
        shiftId: "0193a1c2-7b3d-7c4e-8f5a-0b1c2d3e4f52",
        body: {
          id: "0193a1c2-7b3d-7c4e-8f5a-0b1c2d3e4f53",
          type: "cash_in",
          amountPaisa: 5000,
          reason: "Change from the bank",
        },
      },
    });
    expect(ok.success).toBe(true);
    expect(syncDocumentSchema.safeParse({ ...base, docType: "nothing", payload: {} }).success).toBe(
      false,
    );
  });
});
