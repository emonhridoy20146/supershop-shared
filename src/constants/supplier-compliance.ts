/**
 * Zod-free constants of `schemas/supplier-compliance.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/supplier-compliance.ts` re-exports them.
 */
import type { ComplianceItem, DeductionCategory } from "../schemas/supplier-compliance";
import type { SupplierDocumentState } from "../schemas/supplier-portal";

// SUP-09: deductions and charges --------------------------------------------------------------

export const DEDUCTION_CATEGORIES = [
  "display_rent",
  "listing_fee",
  "promotion_share",
  "rebate",
  "return_claim",
  "price_difference",
  "goods_returned",
  "other",
] as const;

export const DEDUCTION_CATEGORY_LABELS: Readonly<Record<DeductionCategory, string>> = {
  display_rent: "Gondola and display rent",
  listing_fee: "Listing fees",
  promotion_share: "Promotion share",
  rebate: "Rebates and discounts",
  return_claim: "Return claims (damage, expiry, short supply)",
  price_difference: "Price differences",
  goods_returned: "Goods returned",
  other: "Other allowances",
};

/** The category of a trade term's accrual (SRM-03 term types). */
export const TERM_DEDUCTION_CATEGORY: Readonly<Record<string, DeductionCategory>> = {
  display_fee: "display_rent",
  listing_fee: "listing_fee",
  promo_fund: "promotion_share",
  volume_rebate: "rebate",
  base_discount: "rebate",
  payment_discount: "rebate",
};

/** The category of a claim (SRM-05 claim types). */
export const CLAIM_DEDUCTION_CATEGORY: Readonly<Record<string, DeductionCategory>> = {
  damage: "return_claim",
  expiry: "return_claim",
  short_supply: "return_claim",
  price_difference: "price_difference",
  other: "other",
  promotion_funding: "promotion_share",
};

// SUP-14: compliance profile --------------------------------------------------------------------

export const COMPLIANCE_ITEMS = ["bin", "tin", "trade_licence", "bfsa", "bsti", "psr"] as const;

export const COMPLIANCE_ITEM_LABELS: Readonly<Record<ComplianceItem, string>> = {
  bin: "VAT registration (BIN)",
  tin: "Tax identification (TIN)",
  trade_licence: "Trade licence",
  bfsa: "BFSA registration",
  bsti: "BSTI licence",
  psr: "Proof of tax return (PSR)",
};

export const COMPLIANCE_REQUEST_STATUSES = [
  "submitted",
  "approved",
  "rejected",
  "withdrawn",
] as const;

/** The state of one compliance item on a day, with the notice window in days. */
export function complianceState(
  number: string | null,
  expiresOn: string | null,
  today: string,
  noticeDays: number,
): SupplierDocumentState | "missing" {
  if (number === null && expiresOn === null) return "missing";
  if (expiresOn === null) return "no_expiry";
  if (expiresOn < today) return "expired";
  const notice = new Date(Date.parse(`${today}T00:00:00Z`) + noticeDays * 86_400_000)
    .toISOString()
    .slice(0, 10);
  return expiresOn <= notice ? "expiring" : "valid";
}
