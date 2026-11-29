/** How each pricing issue blocks a cart and which business rule the API reports for it. */
import { BUSINESS_RULES, type BusinessRule } from "../rules";
import type { PricingIssue, PricingIssueCode, PricingIssueSeverity } from "./types";

const R = BUSINESS_RULES;

export const PRICING_ISSUE_RULES: Readonly<
  Record<
    PricingIssueCode,
    { readonly severity: PricingIssueSeverity; readonly rule: BusinessRule | null }
  >
> = {
  UNKNOWN_ITEM: { severity: "error", rule: null },
  UNKNOWN_BATCH: { severity: "error", rule: null },
  QTY_INVALID: { severity: "error", rule: null },
  QTY_NOT_WHOLE: { severity: "error", rule: R.QTY_NOT_WHOLE },
  PRODUCT_BLOCKED: { severity: "error", rule: R.PRODUCT_BLOCKED },
  BATCH_EXPIRED: { severity: "error", rule: R.BATCH_EXPIRED },
  PRICE_ABOVE_MRP: { severity: "error", rule: R.PRICE_ABOVE_MRP },
  PRICE_CAPPED_AT_MRP: { severity: "warning", rule: null },
  PRICE_ABOVE_GOVERNMENT_MAX: { severity: "error", rule: R.PRICE_ABOVE_GOVERNMENT_MAX },
  PRICE_OVERRIDE: { severity: "approval", rule: R.APPROVAL_REQUIRED },
  DISCOUNT_LIMIT: { severity: "approval", rule: R.DISCOUNT_LIMIT },
  DISCOUNT_TOO_LARGE: { severity: "error", rule: R.DISCOUNT_EXCEEDS_AMOUNT },
  DISCOUNT_RESTRICTED: { severity: "error", rule: R.PROMOTION_RESTRICTED_ITEM },
  PURCHASE_LIMIT: { severity: "error", rule: R.PURCHASE_LIMIT },
  COUPON_INVALID: { severity: "error", rule: R.COUPON_INVALID },
  COUPON_NOT_APPLICABLE: { severity: "error", rule: R.COUPON_INVALID },
  COUPON_MIN_BILL: { severity: "error", rule: R.COUPON_MIN_BILL },
  COUPON_USED_UP: { severity: "error", rule: R.COUPON_USED_UP },
  COUPON_NEEDS_CUSTOMER: { severity: "error", rule: R.COUPON_INVALID },
  PAYMENT_INVALID: { severity: "error", rule: R.PAYMENT_MISMATCH },
  CHANGE_NOT_CASH: { severity: "error", rule: R.CHANGE_NOT_CASH },
  POINTS_NEED_CUSTOMER: { severity: "error", rule: R.POINTS_INSUFFICIENT },
  POINTS_DISABLED: { severity: "error", rule: R.POINTS_INSUFFICIENT },
  POINTS_INSUFFICIENT: { severity: "error", rule: R.POINTS_INSUFFICIENT },
  POINTS_MIN_REDEEM: { severity: "error", rule: R.POINTS_MIN_REDEEM },
  POINTS_EXCEED_TOTAL: { severity: "error", rule: R.POINTS_EXCEED_TOTAL },
  CREDIT_NEEDS_CUSTOMER: { severity: "error", rule: R.CREDIT_ACCOUNT_INACTIVE },
  CREDIT_ACCOUNT_INACTIVE: { severity: "error", rule: R.CREDIT_ACCOUNT_INACTIVE },
  CREDIT_LIMIT: { severity: "approval", rule: R.CREDIT_LIMIT },
};

export function issue(
  code: PricingIssueCode,
  message: string,
  extra: Partial<Pick<PricingIssue, "lineId" | "promotionId" | "couponCode" | "approved">> = {},
): PricingIssue {
  const { severity, rule } = PRICING_ISSUE_RULES[code];
  return { code, severity, rule, message, ...extra };
}
