import { describe, expect, it } from "vitest";
import { firstBrokenLink, INVOICE_CHAIN_GENESIS, invoiceChainHash } from "./invoice-chain";

const base = {
  saleId: "01890a5d-ac96-774b-bcce-b302099a8057",
  soldAt: "2026-11-30T05:00:00.000Z",
  branchId: "01890a5d-ac96-774b-bcce-b302099a8058",
  terminalId: "01890a5d-ac96-774b-bcce-b302099a8059",
  vatPaisa: 652,
  pricingHash: "ab".repeat(32),
};

function chain(totals: readonly number[]) {
  let prev = INVOICE_CHAIN_GENESIS;
  return totals.map((totalPaisa, index) => {
    const fields = {
      ...base,
      seq: index + 1,
      invoiceNo: `MN-C1-2627-00000${index + 1}`,
      totalPaisa,
    };
    const hash = invoiceChainHash(prev, fields);
    const record = { ...fields, prevHash: prev, hash };
    prev = hash;
    return record;
  });
}

describe("invoice chain (VAT-20)", () => {
  it("links every invoice to the one before and holds when nothing changed", () => {
    const records = chain([5000, 7300, 120]);
    expect(records[1]?.prevHash).toBe(records[0]?.hash);
    expect(firstBrokenLink(records)).toBe(-1);
  });

  it("finds a changed, removed or inserted invoice", () => {
    const records = chain([5000, 7300, 120]);
    const changed = records.map((r, i) => (i === 1 ? { ...r, totalPaisa: 730 } : r));
    expect(firstBrokenLink(changed)).toBe(1);
    expect(firstBrokenLink([records[0], records[2]].flatMap((r) => (r ? [r] : [])))).toBe(1);
    expect(
      invoiceChainHash(INVOICE_CHAIN_GENESIS, { ...base, seq: 1, invoiceNo: "X", totalPaisa: 1 }),
    ).toMatch(/^[0-9a-f]{64}$/);
    expect(() =>
      invoiceChainHash("bad", { ...base, seq: 1, invoiceNo: "X", totalPaisa: 1 }),
    ).toThrow(RangeError);
  });
});
