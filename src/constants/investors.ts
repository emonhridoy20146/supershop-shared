/**
 * Zod-free constants of `schemas/investors.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/investors.ts` re-exports them.
 */
import { divRoundHalfUp } from "../money";
import type { CashAccountType } from "../schemas/accounting";
import type {
  InvestorChargeKind,
  InvestorLedgerKind,
  InvestorPaymentMethod,
  InvestorSettlementStatus,
} from "../schemas/investors";

const BASIS_POINTS_FULL = 10_000;

/** The investor's share of a gross profit: none of a loss (losses carry forward, D-220). */
export function investorShareOf(grossProfitPaisa: number, shareBp: number): number {
  if (grossProfitPaisa <= 0) return 0;
  return Number(
    divRoundHalfUp(BigInt(grossProfitPaisa) * BigInt(shareBp), BigInt(BASIS_POINTS_FULL)),
  );
}

// Charges to the investor (FRN-04) ------------------------------------------------------------

export const INVESTOR_CHARGE_KINDS = ["rent", "electricity", "maintenance", "other"] as const;

export const INVESTOR_CHARGE_KIND_LABELS: Readonly<Record<InvestorChargeKind, string>> = {
  rent: "Rent",
  electricity: "Electricity",
  maintenance: "Maintenance",
  other: "Other",
};

/** `manual`: entered by staff; `monthly_rent`: the agreement's rent, by the job. */
export const INVESTOR_CHARGE_SOURCES = ["manual", "monthly_rent"] as const;

// The investor's account --------------------------------------------------------------------

export const INVESTOR_LEDGER_KINDS = [
  "charge",
  "charge_void",
  "profit_share",
  "payment",
  "receipt",
  "adjustment",
] as const;

export const INVESTOR_LEDGER_KIND_LABELS: Readonly<Record<InvestorLedgerKind, string>> = {
  charge: "Charge",
  charge_void: "Charge cancelled",
  profit_share: "Profit share",
  payment: "Paid to investor",
  receipt: "Received from investor",
  adjustment: "Adjustment",
};

// Settlements (FRN-03) ------------------------------------------------------------------------

/** `draft` → `approved` (share posted) → `paid` (net paid or received); drafts and unpaid ones may be cancelled. */
export const INVESTOR_SETTLEMENT_STATUSES = ["draft", "approved", "paid", "cancelled"] as const;

export const INVESTOR_SETTLEMENT_STATUS_LABELS: Readonly<Record<InvestorSettlementStatus, string>> =
  {
    draft: "Draft",
    approved: "Approved, to pay",
    paid: "Settled",
    cancelled: "Cancelled",
  };

/** Settlements are paid by bank, mobile wallet or from the safe — never from a till drawer. */
export const INVESTOR_PAYMENT_METHODS = ["bank", "mfs", "cash"] as const;

export const INVESTOR_PAYMENT_METHOD_LABELS: Readonly<Record<InvestorPaymentMethod, string>> = {
  bank: "Bank transfer",
  mfs: "Mobile wallet",
  cash: "Cash from the safe",
};

export const INVESTOR_PAYMENT_ACCOUNT_TYPES: Readonly<
  Record<InvestorPaymentMethod, CashAccountType>
> = {
  bank: "bank",
  mfs: "mfs",
  cash: "safe",
};
