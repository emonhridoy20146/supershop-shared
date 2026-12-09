/**
 * Zod-free constants of `schemas/org.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/org.ts` re-exports them.
 */
import type {
  BranchFormat,
  BranchLegalFields,
  BranchSizeClass,
  ClosingRuleInput,
  ClosingRuleStatus,
  VatRegistrationType,
} from "../schemas/org";

// Branch profile (ORG-10) ---------------------------------------------------------------------

export const BRANCH_FORMATS = [
  "hypermarket",
  "supermarket",
  "mini_market",
  "express",
  "cash_and_carry",
] as const;

export const BRANCH_FORMAT_LABELS: Readonly<Record<BranchFormat, string>> = {
  hypermarket: "Hypermarket",
  supermarket: "Supermarket",
  mini_market: "Mini market",
  express: "Express / convenience",
  cash_and_carry: "Cash and carry",
};

export const BRANCH_SIZE_CLASSES = ["small", "medium", "large", "extra_large"] as const;

export const BRANCH_SIZE_CLASS_LABELS: Readonly<Record<BranchSizeClass, string>> = {
  small: "Small",
  medium: "Medium",
  large: "Large",
  extra_large: "Extra large",
};

// Branch VAT fields (ORG-12) ------------------------------------------------------------------

/**
 * `central`: the branch is a unit under the business BIN (13-digit BIN = central BIN + unit
 * suffix). `unit`: the branch is registered on its own BIN.
 */
export const VAT_REGISTRATION_TYPES = ["central", "unit"] as const;

export const VAT_REGISTRATION_TYPE_LABELS: Readonly<Record<VatRegistrationType, string>> = {
  central: "Central registration (unit of the business BIN)",
  unit: "Unit registration (own BIN)",
};

// Shop closing hour (ORG-15) ------------------------------------------------------------------

/**
 * Shops close by 8 pm (Bangladesh Labour Act 2006 s. 114) unless the government exempts them by
 * gazette notification. Opening hours past this time without a valid exemption are a breach.
 */
export const SHOP_CLOSING_TIME = "20:00";

/** Whether a branch keeps the closing-hour rule on `today` (a business date). */
export function closingRuleStatus(branch: ClosingRuleInput, today: string): ClosingRuleStatus {
  const exemptionValid =
    branch.closingRuleExempt &&
    (branch.closingRuleExemptUntil === null || branch.closingRuleExemptUntil >= today);
  if (exemptionValid) return "exempt";
  const lateDay = branch.openingHours.some(
    (day) => !day.closed && day.closes !== null && day.closes > SHOP_CLOSING_TIME,
  );
  return lateDay ? "breach" : "compliant";
}

export function branchLegalIssues(branch: BranchLegalFields): { path: string; message: string }[] {
  const issues: { path: string; message: string }[] = [];
  if (branch.vatRegistrationType === "unit" && branch.bin === null) {
    issues.push({ path: "bin", message: "A branch with its own VAT registration needs its BIN" });
  }
  if (branch.closingRuleExempt && branch.closingRuleExemptionRef === null) {
    issues.push({
      path: "closingRuleExemptionRef",
      message: "Give the gazette notification that exempts this branch",
    });
  }
  return issues;
}

// ---------------------------------------------------------------------------------------------
// Regions (ORG-11): a tree of areas that groups branches for price groups, reports and access.

export const MAX_REGION_DEPTH = 3;

// ---------------------------------------------------------------------------------------------
// Terminals

export const TERMINAL_TYPES = ["web", "desktop"] as const;

/**
 * Every terminal type stored. `online`: the one virtual counter per branch whose invoice series
 * and hash chain online orders are billed in when packed (D-122); made by the API, never listed
 * among the counters or chosen by a client.
 */
export const TERMINAL_TYPE_VALUES = [...TERMINAL_TYPES, "online"] as const;
