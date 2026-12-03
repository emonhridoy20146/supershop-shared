/**
 * Receiving checks (task 6.E3): label-data verification at receiving (PUR-12, D-148). The
 * receiver records what the label says; `labelIssues` compares it with the product master and
 * the rules, so the API and the screens agree on what is non-compliant.
 */
import { z } from "zod";
import { addBusinessDays, businessDaysBetween } from "../dates";
import { businessDateSchema, nullableTextSchema, positivePaisaSchema } from "./common";
import type { UserRefDto } from "./purchasing";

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
export type LabelIssue = (typeof LABEL_ISSUES)[number];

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

const registrationNoSchema = z.string().trim().min(1).max(60).nullable().default(null);

/** What the label of one receipt line says. */
export const labelCheckBodySchema = z.strictObject({
  mrpPaisa: positivePaisaSchema.nullable().default(null),
  mfgDate: businessDateSchema.nullable().default(null),
  expiryDate: businessDateSchema.nullable().default(null),
  bstiNo: registrationNoSchema,
  bfsaNo: registrationNoSchema,
  note: nullableTextSchema(300).default(null),
});
export type LabelCheckBody = z.input<typeof labelCheckBodySchema>;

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

export interface LabelCheckDto {
  readonly goodsReceiptItemId: string;
  readonly lineNo: number;
  readonly mrpPaisa: number | null;
  readonly mfgDate: string | null;
  readonly expiryDate: string | null;
  readonly bstiNo: string | null;
  readonly bfsaNo: string | null;
  readonly note: string | null;
  readonly issues: readonly LabelIssue[];
  readonly compliant: boolean;
  readonly checkedAt: string;
  readonly checkedBy: UserRefDto | null;
}
