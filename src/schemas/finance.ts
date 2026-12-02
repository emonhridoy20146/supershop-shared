/**
 * Advanced finance (FIN-01…20, phase 6): the stored values of the phase-6 finance tables.
 * Request and response schemas come with tasks 6.10–6.14. Stored values: add, never rename.
 */

/** FIN-01 */
export const LANDED_COST_TYPES = ["freight", "labour", "customs", "insurance", "other"] as const;
export type LandedCostType = (typeof LANDED_COST_TYPES)[number];
export const LANDED_COST_BASES = ["value", "qty", "weight"] as const;
export type LandedCostBasis = (typeof LANDED_COST_BASES)[number];

/** FIN-02 / FIN-14 */
export const DEPRECIATION_METHODS = ["straight_line", "reducing_balance"] as const;
export type DepreciationMethod = (typeof DEPRECIATION_METHODS)[number];
export const DEPRECIATION_BOOKS = ["accounting", "tax"] as const;
export type DepreciationBook = (typeof DEPRECIATION_BOOKS)[number];
export const FIXED_ASSET_STATUSES = ["active", "disposed", "written_off"] as const;
export type FixedAssetStatus = (typeof FIXED_ASSET_STATUSES)[number];

/** FIN-03 */
export const BANK_LINE_STATUSES = ["unmatched", "matched", "ignored"] as const;
export type BankLineStatus = (typeof BANK_LINE_STATUSES)[number];

/** FIN-08 / FIN-18 */
export const WITHHOLDING_TYPES = ["vds", "tds"] as const;
export type WithholdingType = (typeof WITHHOLDING_TYPES)[number];

/** FIN-09 / FIN-13 */
export const LOAN_TYPES = ["bank_loan", "owner_loan", "lease"] as const;
export type LoanType = (typeof LOAN_TYPES)[number];

/** FIN-10 */
export const FISCAL_YEAR_STATUSES = ["open", "closing", "closed"] as const;
export type FiscalYearStatus = (typeof FISCAL_YEAR_STATUSES)[number];

/** FIN-11 */
export const PETTY_CASH_ENTRY_TYPES = ["top_up", "spend", "return"] as const;
export type PettyCashEntryType = (typeof PETTY_CASH_ENTRY_TYPES)[number];
