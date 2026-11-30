/**
 * Hash-chained invoice records (VAT-20): every invoice of a counter carries the hash of the one
 * before it, so removing, inserting or changing an issued invoice breaks the chain. Shared so the
 * offline desktop POS chains its own invoices the same way (phase 9).
 */
import { canonicalJson, sha256Hex } from "./pricing/hash";

/** The hash before a counter's first chained invoice. */
export const INVOICE_CHAIN_GENESIS = "0".repeat(64);

export interface InvoiceChainFields {
  readonly seq: number;
  readonly invoiceNo: string;
  readonly saleId: string;
  readonly soldAt: string;
  readonly branchId: string;
  readonly terminalId: string;
  readonly totalPaisa: number;
  readonly vatPaisa: number;
  readonly pricingHash: string;
}

export function invoiceChainHash(prevHash: string, fields: InvoiceChainFields): string {
  if (!/^[0-9a-f]{64}$/.test(prevHash)) throw new RangeError("invalid previous hash");
  return sha256Hex(`${prevHash}\n${canonicalJson(fields)}`);
}

/** Index of the first record whose hash or link does not match, or -1 when the chain holds. */
export function firstBrokenLink(
  records: readonly (InvoiceChainFields & { readonly prevHash: string; readonly hash: string })[],
  startHash: string = INVOICE_CHAIN_GENESIS,
): number {
  let expectedPrev = startHash;
  for (const [index, record] of records.entries()) {
    const fields: InvoiceChainFields = {
      seq: record.seq,
      invoiceNo: record.invoiceNo,
      saleId: record.saleId,
      soldAt: record.soldAt,
      branchId: record.branchId,
      terminalId: record.terminalId,
      totalPaisa: record.totalPaisa,
      vatPaisa: record.vatPaisa,
      pricingHash: record.pricingHash,
    };
    if (
      record.prevHash !== expectedPrev ||
      invoiceChainHash(expectedPrev, fields) !== record.hash
    ) {
      return index;
    }
    expectedPrev = record.hash;
  }
  return -1;
}
