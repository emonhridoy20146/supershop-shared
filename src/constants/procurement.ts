/**
 * Zod-free constants of `schemas/procurement.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/procurement.ts` re-exports them.
 */
import { paisa, percentOf } from "../money";
import type { SupplierTermType, TermPeriod } from "../schemas/procurement";

/** SRM-01 */
export const REQUISITION_STATUSES = [
  "draft",
  "submitted",
  "approved",
  "rejected",
  "ordered",
  "cancelled",
] as const;

/** SRM-02 */
export const RFQ_STATUSES = ["draft", "sent", "closed", "awarded", "cancelled"] as const;

/** SRM-03 */
export const SUPPLIER_TERM_TYPES = [
  "base_discount",
  "volume_rebate",
  "listing_fee",
  "promo_fund",
  "payment_discount",
  "display_fee",
] as const;

/** SRM-05 */
export const SUPPLIER_CLAIM_TYPES = [
  "damage",
  "expiry",
  "short_supply",
  "price_difference",
  "other",
  /** PRC-19 (D-192): a supplier's or brand's share of promotions, raised from a funder claim. */
  "promotion_funding",
] as const;

/** The types staff raise by hand; promotion funding comes only from a funder claim. */
export const MANUAL_SUPPLIER_CLAIM_TYPES = [
  "damage",
  "expiry",
  "short_supply",
  "price_difference",
  "other",
] as const;

export const SUPPLIER_CLAIM_STATUSES = ["raised", "accepted", "rejected", "settled"] as const;

/** SRM-07 */
export const ASN_STATUSES = ["submitted", "received", "cancelled"] as const;

/** SRM-08: the supplier's answer to a purchase order. */
export const PO_SUPPLIER_RESPONSES = ["confirmed", "declined", "changes_proposed"] as const;

/** SRM-11 */
export const SUPPLIER_PRICE_LIST_STATUSES = ["draft", "submitted", "approved", "rejected"] as const;

/** SRM-09 */
export const STOCK_OWNERSHIPS = ["own", "consignment"] as const;

/** SRM-10 */
export const SUPPLIER_DOCUMENT_TYPES = [
  "trade_licence",
  "bin_certificate",
  "tin_certificate",
  "bsti_certificate",
  "agreement",
  "other",
  "bfsa_certificate",
  "psr_certificate",
] as const;

// ---------------------------------------------------------------------------------------------
// Task 6.7: trade terms (SRM-03), rebate accrual and settlement (SRM-04), claims (SRM-05),
// debit notes

export const TERM_PERIODS = ["month", "quarter", "year"] as const;

export const FEE_PERIODS = ["once", ...TERM_PERIODS] as const;

/** Term types the system accrues (the others are agreed terms shown on orders and payments). */
export const ACCRUED_TERM_TYPES = [
  "volume_rebate",
  "listing_fee",
  "display_fee",
  "promo_fund",
] as const satisfies readonly SupplierTermType[];

/**
 * SRM-04: which calendar period a range is exactly — a whole month, quarter or year — or null.
 * Accruals run per calendar period, so a rate or fee is never split across a partial one.
 */
export function calendarPeriodOf(from: string, to: string): TermPeriod | null {
  const [fy, fm, fd] = from.split("-").map(Number) as [number, number, number];
  const [ty, tm, td] = to.split("-").map(Number) as [number, number, number];
  if (fd !== 1 || fy !== ty) return null;
  const lastDay = new Date(Date.UTC(ty, tm, 0)).getUTCDate();
  if (td !== lastDay) return null;
  if (fm === tm) return "month";
  if (tm - fm === 2 && (fm - 1) % 3 === 0) return "quarter";
  if (fm === 1 && tm === 12) return "year";
  return null;
}

/**
 * SRM-04: a volume rebate for a period's net purchases — the rate of the highest slab reached,
 * on the whole amount, rounded half up to the paisa.
 */
export function volumeRebatePaisa(
  basisPaisa: number,
  slabs: readonly { readonly fromPaisa: number; readonly rateBp: number }[],
): number {
  if (basisPaisa <= 0) return 0;
  let rateBp = 0;
  for (const slab of slabs) if (basisPaisa >= slab.fromPaisa) rateBp = slab.rateBp;
  return percentOf(paisa(basisPaisa), rateBp);
}

// ---------------------------------------------------------------------------------------------
// Task 6.9: consignment stock and settlement (SRM-09)

/** Movement types that use up a consignment supplier's goods (net of sales returns). */
export const CONSIGNMENT_CONSUMING_MOVEMENTS = [
  "sale",
  "sale_return",
  "adjustment",
  "count",
  "repack_out",
  "destruction",
] as const;
