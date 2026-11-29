/**
 * Business-rule names sent as `details.rule` with `422 BUSINESS_RULE` (and with `403` when a
 * rule, not a permission, blocks access). Clients switch on these, so add names; never rename
 * one. Sources: docs/07-business-rules.md and docs/06-security.md.
 */
export const BUSINESS_RULES = {
  // Access and organisation (phase 1)
  /** The account must change its password before doing anything else. */
  PASSWORD_CHANGE_REQUIRED: "PASSWORD_CHANGE_REQUIRED",
  /** The password breaks a policy that depends on the account (contains the name, reused …). */
  PASSWORD_POLICY: "PASSWORD_POLICY",
  /** The current password given for a change is wrong. */
  CURRENT_PASSWORD_INVALID: "CURRENT_PASSWORD_INVALID",
  /** The PIN is too easy to guess (repeated or sequential digits). */
  PIN_POLICY: "PIN_POLICY",
  /** The last active owner cannot be deactivated or lose the owner role. */
  LAST_OWNER: "LAST_OWNER",
  /** Users cannot deactivate themselves or change their own roles and branches. */
  SELF_CHANGE: "SELF_CHANGE",
  /** A role or permission cannot be granted by someone who does not hold it. */
  PRIVILEGE_ESCALATION: "PRIVILEGE_ESCALATION",
  /** The owner role is fixed. */
  ROLE_LOCKED: "ROLE_LOCKED",
  /** An archived role cannot be assigned; a role in use cannot be archived. */
  ROLE_INACTIVE: "ROLE_INACTIVE",
  ROLE_IN_USE: "ROLE_IN_USE",
  /** The user or the branch they act in is not allowed for this action. */
  BRANCH_INACTIVE: "BRANCH_INACTIVE",
  TERMINAL_INACTIVE: "TERMINAL_INACTIVE",
  /** The last active branch cannot be deactivated. */
  LAST_BRANCH: "LAST_BRANCH",
  /** The setting cannot be overridden per branch. */
  SETTING_NOT_BRANCH_SCOPED: "SETTING_NOT_BRANCH_SCOPED",
  /** A user must keep at least one branch unless they are an owner. */
  BRANCH_REQUIRED: "BRANCH_REQUIRED",
  /** Number series only move forward; numbers are never reused. */
  NUMBER_SERIES_BACKWARDS: "NUMBER_SERIES_BACKWARDS",
  /** A file is not of an allowed type or is too large for its purpose. */
  FILE_REJECTED: "FILE_REJECTED",
  /** Regions nest at most `MAX_REGION_DEPTH` levels deep. */
  REGION_DEPTH: "REGION_DEPTH",
  /** A region cannot be moved below itself or one of its own sub-regions. */
  REGION_CYCLE: "REGION_CYCLE",
  /** A region with active branches or active sub-regions cannot be deactivated. */
  REGION_IN_USE: "REGION_IN_USE",
  /** A deactivated region cannot take branches or sub-regions. */
  REGION_INACTIVE: "REGION_INACTIVE",

  // Documents and periods
  /** No document on or before the period lock date may be created, voided or reversed. */
  PERIOD_LOCKED: "PERIOD_LOCKED",
  /** Posted documents are immutable; correct them with a reversing document. */
  DOCUMENT_POSTED: "DOCUMENT_POSTED",
  /** The creator of a document cannot approve it. */
  SELF_APPROVAL: "SELF_APPROVAL",
  /** The action needs an approval (manager PIN or approval request) first. */
  APPROVAL_REQUIRED: "APPROVAL_REQUIRED",

  // Prices, stock and selling (phases 2–3)
  PRICE_ABOVE_MRP: "PRICE_ABOVE_MRP",
  PRICE_ABOVE_GOVERNMENT_MAX: "PRICE_ABOVE_GOVERNMENT_MAX",
  BATCH_EXPIRED: "BATCH_EXPIRED",
  PRODUCT_BLOCKED: "PRODUCT_BLOCKED",
  PRODUCT_DISCONTINUED: "PRODUCT_DISCONTINUED",
  QTY_NOT_WHOLE: "QTY_NOT_WHOLE",
  NEGATIVE_STOCK: "NEGATIVE_STOCK",
  PRICING_MISMATCH: "PRICING_MISMATCH",
  PAYMENT_MISMATCH: "PAYMENT_MISMATCH",
  /** Only cash may exceed the total; change is given in cash. */
  CHANGE_NOT_CASH: "CHANGE_NOT_CASH",
  DISCOUNT_LIMIT: "DISCOUNT_LIMIT",
  SHIFT_NOT_OPEN: "SHIFT_NOT_OPEN",
  SHIFT_ALREADY_OPEN: "SHIFT_ALREADY_OPEN",
  HELD_CARTS_OPEN: "HELD_CARTS_OPEN",
  RETURN_QTY_EXCEEDED: "RETURN_QTY_EXCEEDED",
  RETURN_WINDOW: "RETURN_WINDOW",
  VOID_NOT_SAME_DAY: "VOID_NOT_SAME_DAY",
  POINTS_INSUFFICIENT: "POINTS_INSUFFICIENT",
  POINTS_MIN_REDEEM: "POINTS_MIN_REDEEM",

  // Credit (phase 3)
  CREDIT_ACCOUNT_INACTIVE: "CREDIT_ACCOUNT_INACTIVE",
  CREDIT_LIMIT: "CREDIT_LIMIT",
  CREDIT_OVERDUE: "CREDIT_OVERDUE",
  CREDIT_OVERRIDE_CEILING: "CREDIT_OVERRIDE_CEILING",
} as const;

export type BusinessRule = (typeof BUSINESS_RULES)[keyof typeof BUSINESS_RULES];

export function isBusinessRule(value: unknown): value is BusinessRule {
  return typeof value === "string" && Object.hasOwn(BUSINESS_RULES, value);
}
