/**
 * Zod-free constants of `schemas/receiving.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/receiving.ts` re-exports them.
 */
import { addBusinessDays, businessDaysBetween } from "../dates";
import type { LabelIssue } from "../schemas/receiving";

export const LABEL_ISSUES = [
  "mrp_missing",
  "mrp_mismatch",
  "price_above_mrp",
  "expiry_missing",
  "expired",
  "short_dated",
  "mfg_in_future",
  "mfg_after_expiry",
  "bsti_missing",
  "bsti_mismatch",
  "bfsa_missing",
  "bfsa_mismatch",
  "bfsa_registration_expired",
] as const;

export const LABEL_ISSUE_LABELS: Readonly<Record<LabelIssue, string>> = {
  mrp_missing: "No MRP printed",
  mrp_mismatch: "MRP differs from the product's MRP",
  price_above_mrp: "Our selling price is above the printed MRP",
  expiry_missing: "No expiry date printed",
  expired: "Already expired",
  short_dated: "Expires too soon",
  mfg_in_future: "Manufacture date is in the future",
  mfg_after_expiry: "Manufacture date is after the expiry date",
  bsti_missing: "No BSTI licence number on a BSTI-certified product",
  bsti_mismatch: "BSTI licence number differs from the product's",
  bfsa_missing: "No BFSA registration number",
  bfsa_mismatch: "BFSA registration number differs from the product's",
  bfsa_registration_expired: "The product's BFSA registration has expired",
};

function sameNumber(a: string, b: string): boolean {
  const clean = (value: string) => value.replace(/[\s-]/g, "").toUpperCase();
  return clean(a) === clean(b);
}

/** PUR-12: what is wrong with a label, given the product master and the receiving rules. */
export function labelIssues(input: {
  readonly label: {
    readonly mrpPaisa: number | null;
    readonly mfgDate: string | null;
    readonly expiryDate: string | null;
    readonly bstiNo: string | null;
    readonly bfsaNo: string | null;
  };
  readonly product: {
    readonly mrpPaisa: number | null;
    readonly pricePaisa: number;
    readonly trackExpiry: boolean;
    readonly bstiLicenceNo: string | null;
    readonly bfsaNo: string | null;
    readonly bfsaValidUntil: string | null;
  };
  readonly today: string;
  readonly minDaysToExpiry: number;
}): LabelIssue[] {
  const { label, product, today } = input;
  const issues: LabelIssue[] = [];
  if (product.mrpPaisa !== null) {
    if (label.mrpPaisa === null) issues.push("mrp_missing");
    else if (label.mrpPaisa !== product.mrpPaisa) issues.push("mrp_mismatch");
  }
  if (label.mrpPaisa !== null && product.pricePaisa > label.mrpPaisa) {
    issues.push("price_above_mrp");
  }
  if (product.trackExpiry && label.expiryDate === null) issues.push("expiry_missing");
  if (label.expiryDate !== null) {
    if (label.expiryDate <= today) issues.push("expired");
    else if (businessDaysBetween(today, label.expiryDate) < input.minDaysToExpiry) {
      issues.push("short_dated");
    }
  }
  if (label.mfgDate !== null) {
    if (label.mfgDate > today) issues.push("mfg_in_future");
    if (label.expiryDate !== null && label.mfgDate > label.expiryDate) {
      issues.push("mfg_after_expiry");
    }
  }
  if (product.bstiLicenceNo) {
    if (!label.bstiNo) issues.push("bsti_missing");
    else if (!sameNumber(label.bstiNo, product.bstiLicenceNo)) issues.push("bsti_mismatch");
  }
  if (product.bfsaNo) {
    if (!label.bfsaNo) issues.push("bfsa_missing");
    else if (!sameNumber(label.bfsaNo, product.bfsaNo)) issues.push("bfsa_mismatch");
  }
  if (product.bfsaValidUntil !== null && product.bfsaValidUntil < today) {
    issues.push("bfsa_registration_expired");
  }
  return issues;
}

/** The last day a product received today may expire and still count as fresh enough. */
export function shortDatedBefore(today: string, minDaysToExpiry: number): string {
  return addBusinessDays(today, minDaysToExpiry);
}
