/**
 * Zod-free constants of `schemas/accounting.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/accounting.ts` re-exports them.
 */
import { MFS_PAYMENT_METHODS } from "../pricing/constants";
import type {
  AccountType,
  CashAccountType,
  CashFlowActivity,
  CashForecastSource,
  ChartAccount,
  ExpenseKind,
  PayableAgeingBucket,
  SupplierPaymentMethod,
  SystemAccountKey,
} from "../schemas/accounting";

/**
 * Money: cash accounts, cheques, the chart of accounts and the journal, expenses, supplier
 * payments (phase 4; docs/03-database.md "Cash, bank, accounting", docs/07 §12–13).
 */

/** ACC-01: the five classes of the chart of accounts. */
export const ACCOUNT_TYPES = ["asset", "liability", "equity", "income", "expense"] as const;

/** Debit-normal classes grow with debits; the others with credits. */
export function isDebitNormal(type: AccountType): boolean {
  return type === "asset" || type === "expense";
}

/** PAY-03: where money is kept. */
export const CASH_ACCOUNT_TYPES = ["till", "safe", "bank", "mfs"] as const;

/** PAY-06 */
export const CHEQUE_DIRECTIONS = ["issued", "received"] as const;

export const CHEQUE_STATUSES = ["pending", "cleared", "bounced", "cancelled"] as const;

export const CHEQUE_PARTY_TYPES = ["supplier", "customer", "other"] as const;

/** PAY-01: how a supplier is paid. */
export const SUPPLIER_PAYMENT_METHODS = ["cash", "bank", "cheque", "mfs"] as const;

/** ACC-03/04/08: what an expense record is. */
export const EXPENSE_KINDS = ["expense", "salary", "staff_advance"] as const;

/** ACC-04: money the owner takes out or puts in. */
export const OWNER_TRANSACTION_TYPES = ["drawing", "capital"] as const;

/** OPS-01: the run log of background jobs. */
export const JOB_RUN_STATUSES = ["running", "succeeded", "failed"] as const;

// ---------------------------------------------------------------------------------------------
// Default chart of accounts (ACC-01). Automatic postings (docs/07 §12) find their accounts by
// `systemKey`; the owner may rename or re-code them and add their own accounts.

export const SYSTEM_ACCOUNT_KEYS = [
  "cash_tills",
  "cash_safe",
  "bank",
  "mfs_clearing",
  "card_clearing",
  "cod_receivable",
  "accounts_receivable",
  "doubtful_debt_provision",
  "inventory",
  "input_vat",
  "supplier_advances",
  "staff_advances",
  "inter_branch",
  "accounts_payable",
  "output_vat",
  "store_credit",
  "capital",
  "drawings",
  "retained_earnings",
  "sales",
  "sales_returns",
  "cash_rounding",
  "other_income",
  "cogs",
  "input_vat_adjustments",
  "shrinkage",
  "loyalty_expense",
  "bad_debt",
  "doubtful_debt_expense",
  "rent",
  "salaries",
  "utilities",
  "general_expenses",
  // SRM-03/04/05 (D-135)
  "rebates_receivable",
  "supplier_income",
  "consignment_payable",
  // D-159 (Q-SRM1): rebates and price allowances on purchases reduce cost of sales
  "purchase_rebates",
  // D-159 (Q-ORG13): sales between the owner's legal entities
  "intercompany_receivable",
  "intercompany_payable",
  "intercompany_sales",
  // FIN-02/09 (D-139)
  "fixed_assets",
  "accumulated_depreciation",
  "loans_payable",
  "depreciation",
  "loan_interest",
  "asset_disposal",
  // FIN-08 (D-142)
  "vds_payable",
  "tds_payable",
  // HRM-07/10 (D-145)
  "salaries_payable",
  "payroll_deductions",
  // HRM-17 (D-154)
  "salary_tax_payable",
  // FIN-13/20 (D-150)
  "rou_assets",
  "rou_accumulated_depreciation",
  "lease_liabilities",
  "lease_interest",
  "rou_depreciation",
  // CMP-04 (D-155)
  "fines_penalties",
  "advance_tax",
  "income_tax_payable",
  // MKT-05 gift cards (D-169)
  "gift_card_liability",
  "gift_card_breakage",
  // FIN-15 (D-205): IFRS 15 loyalty points
  "loyalty_liability",
  "loyalty_breakage",
  // INT-01, PAY-07, ONL-14 online payments (D-170)
  "gateway_clearing",
  "order_prepayments",
  "gateway_fees",
  "courier_charges",
  // PAY-11 (D-203): chargebacks the acquirer took back
  "payment_dispute_losses",
  // SVC-03 (D-182): goodwill given to customers by customer service
  "customer_goodwill",
  // PRC-15/16/19 (D-191): what promotion funders owe, and the income it is
  "funder_receivable",
  "promotion_funding_income",
  // FRN-03/04 (D-220): what investor stores' investors are owed, their share, charges recovered
  "investor_payable",
  "investor_profit_share",
  "investor_charge_recoveries",
] as const;

export const DEFAULT_CHART_OF_ACCOUNTS: readonly ChartAccount[] = [
  { code: "1100", name: "Cash in tills", type: "asset", systemKey: "cash_tills" },
  { code: "1110", name: "Cash in safe", type: "asset", systemKey: "cash_safe" },
  { code: "1120", name: "Bank accounts", type: "asset", systemKey: "bank" },
  { code: "1130", name: "MFS and QR receipts", type: "asset", systemKey: "mfs_clearing" },
  {
    code: "1135",
    name: "Cash on delivery to collect",
    type: "asset",
    systemKey: "cod_receivable",
  },
  { code: "1140", name: "Card receipts", type: "asset", systemKey: "card_clearing" },
  {
    code: "1150",
    name: "Promotion funding receivable (banks, MFS, suppliers)",
    type: "asset",
    systemKey: "funder_receivable",
  },
  {
    code: "1145",
    name: "Online payment gateway receipts",
    type: "asset",
    systemKey: "gateway_clearing",
  },
  {
    code: "1200",
    name: "Accounts receivable (baki)",
    type: "asset",
    systemKey: "accounts_receivable",
  },
  {
    code: "1210",
    name: "Provision for doubtful debts",
    type: "asset",
    systemKey: "doubtful_debt_provision",
  },
  {
    code: "1220",
    name: "Supplier rebates and claims receivable",
    type: "asset",
    systemKey: "rebates_receivable",
  },
  {
    code: "1230",
    name: "Inter-company receivables",
    type: "asset",
    systemKey: "intercompany_receivable",
  },
  { code: "1300", name: "Inventory", type: "asset", systemKey: "inventory" },
  {
    code: "1990",
    name: "Inter-branch current account",
    type: "asset",
    systemKey: "inter_branch",
  },
  { code: "1400", name: "Input VAT", type: "asset", systemKey: "input_vat" },
  { code: "1500", name: "Advances to suppliers", type: "asset", systemKey: "supplier_advances" },
  { code: "1600", name: "Advances to staff", type: "asset", systemKey: "staff_advances" },
  { code: "1700", name: "Fixed assets", type: "asset", systemKey: "fixed_assets" },
  {
    code: "1790",
    name: "Accumulated depreciation",
    type: "asset",
    systemKey: "accumulated_depreciation",
  },
  { code: "2100", name: "Accounts payable", type: "liability", systemKey: "accounts_payable" },
  {
    code: "2150",
    name: "Consignment goods payable",
    type: "liability",
    systemKey: "consignment_payable",
  },
  {
    code: "2160",
    name: "Inter-company payables",
    type: "liability",
    systemKey: "intercompany_payable",
  },
  { code: "2200", name: "Output VAT", type: "liability", systemKey: "output_vat" },
  {
    code: "2210",
    name: "VAT deducted at source payable",
    type: "liability",
    systemKey: "vds_payable",
  },
  {
    code: "2220",
    name: "Tax deducted at source payable",
    type: "liability",
    systemKey: "tds_payable",
  },
  { code: "2300", name: "Customer store credit", type: "liability", systemKey: "store_credit" },
  {
    code: "2310",
    name: "Gift cards outstanding",
    type: "liability",
    systemKey: "gift_card_liability",
  },
  {
    code: "2330",
    name: "Loyalty points deferred revenue",
    type: "liability",
    systemKey: "loyalty_liability",
  },
  {
    code: "2340",
    name: "Investor store accounts",
    type: "liability",
    systemKey: "investor_payable",
  },
  {
    code: "2320",
    name: "Online order prepayments",
    type: "liability",
    systemKey: "order_prepayments",
  },
  { code: "2400", name: "Loans payable", type: "liability", systemKey: "loans_payable" },
  { code: "1250", name: "Advance tax paid", type: "asset", systemKey: "advance_tax" },
  { code: "1750", name: "Right-of-use assets", type: "asset", systemKey: "rou_assets" },
  {
    code: "1760",
    name: "Right-of-use accumulated depreciation",
    type: "asset",
    systemKey: "rou_accumulated_depreciation",
  },
  { code: "2230", name: "Income tax payable", type: "liability", systemKey: "income_tax_payable" },
  { code: "2500", name: "Salaries payable", type: "liability", systemKey: "salaries_payable" },
  {
    code: "2520",
    name: "Income tax withheld from salaries",
    type: "liability",
    systemKey: "salary_tax_payable",
  },
  { code: "2600", name: "Lease liabilities", type: "liability", systemKey: "lease_liabilities" },
  {
    code: "2510",
    name: "Payroll deductions payable",
    type: "liability",
    systemKey: "payroll_deductions",
  },
  { code: "3100", name: "Owner's capital", type: "equity", systemKey: "capital" },
  { code: "3200", name: "Owner's drawings", type: "equity", systemKey: "drawings" },
  { code: "3300", name: "Retained earnings", type: "equity", systemKey: "retained_earnings" },
  { code: "4100", name: "Sales", type: "income", systemKey: "sales" },
  {
    code: "4110",
    name: "Inter-company sales",
    type: "income",
    systemKey: "intercompany_sales",
  },
  { code: "4200", name: "Sales returns", type: "income", systemKey: "sales_returns" },
  { code: "4300", name: "Cash rounding", type: "income", systemKey: "cash_rounding" },
  {
    code: "4400",
    name: "Promotion funding from partners",
    type: "income",
    systemKey: "promotion_funding_income",
  },
  {
    code: "4500",
    name: "Charges recovered from investors",
    type: "income",
    systemKey: "investor_charge_recoveries",
  },
  { code: "4900", name: "Other income", type: "income", systemKey: "other_income" },
  {
    code: "4910",
    name: "Supplier rebates, claims and allowances",
    type: "income",
    systemKey: "supplier_income",
  },
  {
    code: "4920",
    name: "Gain or loss on asset disposal",
    type: "income",
    systemKey: "asset_disposal",
  },
  {
    code: "4930",
    name: "Gift card breakage (expired balances)",
    type: "income",
    systemKey: "gift_card_breakage",
  },
  {
    code: "4940",
    name: "Loyalty points breakage (expired points)",
    type: "income",
    systemKey: "loyalty_breakage",
  },
  { code: "5100", name: "Cost of goods sold", type: "expense", systemKey: "cogs" },
  {
    code: "5110",
    name: "Supplier rebates and price allowances (reduce cost of sales)",
    type: "expense",
    systemKey: "purchase_rebates",
  },
  {
    code: "5150",
    name: "Input VAT taken back and recovered",
    type: "expense",
    systemKey: "input_vat_adjustments",
  },
  { code: "5200", name: "Shrinkage and damage", type: "expense", systemKey: "shrinkage" },
  { code: "5300", name: "Loyalty points redeemed", type: "expense", systemKey: "loyalty_expense" },
  { code: "5400", name: "Bad debts written off", type: "expense", systemKey: "bad_debt" },
  {
    code: "5410",
    name: "Doubtful debts provided for",
    type: "expense",
    systemKey: "doubtful_debt_expense",
  },
  { code: "6100", name: "Rent", type: "expense", systemKey: "rent" },
  { code: "6200", name: "Salaries and wages", type: "expense", systemKey: "salaries" },
  { code: "6300", name: "Electricity, water and gas", type: "expense", systemKey: "utilities" },
  { code: "6400", name: "Depreciation", type: "expense", systemKey: "depreciation" },
  { code: "6500", name: "Loan interest", type: "expense", systemKey: "loan_interest" },
  { code: "6510", name: "Lease interest", type: "expense", systemKey: "lease_interest" },
  {
    code: "6410",
    name: "Right-of-use depreciation",
    type: "expense",
    systemKey: "rou_depreciation",
  },
  { code: "6600", name: "Payment gateway charges", type: "expense", systemKey: "gateway_fees" },
  { code: "6610", name: "Courier charges", type: "expense", systemKey: "courier_charges" },
  { code: "6620", name: "Customer goodwill", type: "expense", systemKey: "customer_goodwill" },
  {
    code: "6630",
    name: "Payment disputes lost",
    type: "expense",
    systemKey: "payment_dispute_losses",
  },
  {
    code: "6700",
    name: "Investor store profit share",
    type: "expense",
    systemKey: "investor_profit_share",
  },
  { code: "6800", name: "Fines and penalties", type: "expense", systemKey: "fines_penalties" },
  { code: "6900", name: "General expenses", type: "expense", systemKey: "general_expenses" },
];

/** The ledger account a cash account of each type posts to by default. */
export const CASH_ACCOUNT_LEDGER: Readonly<Record<CashAccountType, SystemAccountKey>> = {
  till: "cash_tills",
  safe: "cash_safe",
  bank: "bank",
  mfs: "mfs_clearing",
};

// ---------------------------------------------------------------------------------------------
// PAY-01/02/06: supplier payments, payables, cheques

/** The cash account types each supplier-payment method may draw on. */
export const SUPPLIER_PAYMENT_ACCOUNT_TYPES: Readonly<
  Record<SupplierPaymentMethod, readonly CashAccountType[]>
> = {
  cash: ["till", "safe"],
  bank: ["bank"],
  cheque: ["bank"],
  mfs: ["mfs"],
};

export const SUPPLIER_PAYMENT_METHOD_LABELS: Readonly<Record<SupplierPaymentMethod, string>> = {
  cash: "Cash",
  bank: "Bank transfer",
  cheque: "Cheque",
  mfs: "Mobile wallet",
};

/** PAY-02: payable ageing by days past due. */
export const PAYABLE_AGEING_BUCKETS = ["notDue", "d1to30", "d31to60", "d61to90", "over90"] as const;

export function payableAgeingBucket(daysOverdue: number): PayableAgeingBucket {
  if (daysOverdue <= 0) return "notDue";
  if (daysOverdue <= 30) return "d1to30";
  if (daysOverdue <= 60) return "d31to60";
  if (daysOverdue <= 90) return "d61to90";
  return "over90";
}

// ---------------------------------------------------------------------------------------------
// PAY-03/04/05: cash accounts, transfers and deposits, cash position, MFS verification

export const CASH_ACCOUNT_TYPE_LABELS: Readonly<Record<CashAccountType, string>> = {
  till: "Counter tills",
  safe: "Safe",
  bank: "Bank account",
  mfs: "Mobile wallet",
};

/** Tills and safes always belong to a branch; banks and wallets may be company-wide. */
export function cashAccountNeedsBranch(type: CashAccountType): boolean {
  return type === "till" || type === "safe";
}

/** PAY-05: the wallet and QR methods whose transaction ids are matched to statements. */

/** PAY-05: wallet payments and Bangla QR, all settled through MFS clearing. */
export const MFS_VERIFY_METHODS = [...MFS_PAYMENT_METHODS, "bangla_qr"] as const;

export const MFS_PAYMENT_SOURCES = ["sale", "customer_payment", "stored_value"] as const;

// ---------------------------------------------------------------------------------------------
// ACC-03/04/05/08: expenses, recurring expenses, owner drawings and capital, manual journals

export const EXPENSE_KIND_LABELS: Readonly<Record<ExpenseKind, string>> = {
  expense: "Expense",
  salary: "Salary",
  staff_advance: "Staff advance",
};

/** Created on first use; the owner adds more, each on an expense account. */
export const DEFAULT_EXPENSE_CATEGORIES: readonly {
  readonly name: string;
  readonly systemKey: SystemAccountKey;
}[] = [
  { name: "Rent", systemKey: "rent" },
  { name: "Salaries and wages", systemKey: "salaries" },
  { name: "Electricity, water and gas", systemKey: "utilities" },
  { name: "General expenses", systemKey: "general_expenses" },
];

/** The day a monthly item falls on in a month (`dayOfMonth` ≤ 28, so every month has it). */
export function recurringDueDate(yearMonth: string, dayOfMonth: number): string {
  if (!/^\d{4}-\d{2}$/.test(yearMonth)) throw new RangeError("yearMonth is YYYY-MM");
  if (!Number.isInteger(dayOfMonth) || dayOfMonth < 1 || dayOfMonth > 28) {
    throw new RangeError("dayOfMonth is 1–28");
  }
  return `${yearMonth}-${String(dayOfMonth).padStart(2, "0")}`;
}

/**
 * The due dates from the month after `lastGeneratedOn` (or the month of `createdOn`, on or after
 * that day) up to `today`, oldest first.
 */
export function recurringDueDates(input: {
  readonly dayOfMonth: number;
  readonly createdOn: string;
  readonly lastGeneratedOn: string | null;
  readonly today: string;
}): string[] {
  const out: string[] = [];
  let month = (input.lastGeneratedOn ?? input.createdOn).slice(0, 7);
  if (input.lastGeneratedOn) month = nextMonth(month);
  for (let guard = 0; guard < 240; guard += 1) {
    const due = recurringDueDate(month, input.dayOfMonth);
    if (due > input.today) break;
    if (input.lastGeneratedOn !== null || due >= input.createdOn) out.push(due);
    month = nextMonth(month);
  }
  return out;
}

function nextMonth(yearMonth: string): string {
  const year = Number(yearMonth.slice(0, 4));
  const month = Number(yearMonth.slice(5, 7));
  return month === 12 ? `${year + 1}-01` : `${year}-${String(month + 1).padStart(2, "0")}`;
}

/**
 * ACC-05: accounts a manual journal may not touch — their balances belong to a sub-ledger
 * (stock, customer and supplier ledgers, drawers, store credit) and a journal would part them.
 */
export const SUBLEDGER_ACCOUNT_KEYS = [
  "inventory",
  "accounts_receivable",
  "accounts_payable",
  "supplier_advances",
  "store_credit",
  "gift_card_liability",
  "cash_tills",
  // Balanced by the posting service between branches (D-119); never posted by hand.
  "inter_branch",
  // Online orders: posted at packing, cleared at delivery settlement (D-122).
  "cod_receivable",
  // D-159 (Q-ORG13): posted by inter-company sales, cleared by their settlements.
  "intercompany_receivable",
  "intercompany_payable",
] as const satisfies readonly SystemAccountKey[];

// Cash-flow statement and cash forecast (FIN-07; task 7.14 part 2c, D-180) -----------------------

/** Where a ledger account's cash movements belong (IAS 7); `cash` accounts are the cash itself. */
export const CASH_FLOW_ACTIVITIES = ["operating", "investing", "financing"] as const;

export const CASH_FLOW_ACTIVITY_LABELS: Readonly<Record<CashFlowActivity, string>> = {
  operating: "Operating activities",
  investing: "Investing activities",
  financing: "Financing activities",
};

/**
 * Each system account: cash and cash equivalents, or the activity whose cash it explains.
 * Interest paid is operating (IAS 7 allows either; one choice, kept). Accounts the user adds
 * follow their nearest system parent, else their type (equity: financing; the rest: operating).
 */
export const CASH_FLOW_CLASS: Readonly<Record<SystemAccountKey, CashFlowActivity | "cash">> = {
  cash_tills: "cash",
  cash_safe: "cash",
  bank: "cash",
  mfs_clearing: "cash",
  card_clearing: "cash",
  gateway_clearing: "cash",
  cod_receivable: "operating",
  accounts_receivable: "operating",
  doubtful_debt_provision: "operating",
  inventory: "operating",
  input_vat: "operating",
  supplier_advances: "operating",
  staff_advances: "operating",
  inter_branch: "operating",
  accounts_payable: "operating",
  output_vat: "operating",
  store_credit: "operating",
  capital: "financing",
  drawings: "financing",
  retained_earnings: "financing",
  sales: "operating",
  sales_returns: "operating",
  cash_rounding: "operating",
  other_income: "operating",
  cogs: "operating",
  input_vat_adjustments: "operating",
  shrinkage: "operating",
  loyalty_expense: "operating",
  bad_debt: "operating",
  doubtful_debt_expense: "operating",
  rent: "operating",
  salaries: "operating",
  utilities: "operating",
  general_expenses: "operating",
  rebates_receivable: "operating",
  supplier_income: "operating",
  consignment_payable: "operating",
  purchase_rebates: "operating",
  intercompany_receivable: "financing",
  intercompany_payable: "financing",
  intercompany_sales: "operating",
  fixed_assets: "investing",
  accumulated_depreciation: "investing",
  loans_payable: "financing",
  depreciation: "operating",
  loan_interest: "operating",
  asset_disposal: "investing",
  vds_payable: "operating",
  tds_payable: "operating",
  salaries_payable: "operating",
  payroll_deductions: "operating",
  salary_tax_payable: "operating",
  rou_assets: "investing",
  rou_accumulated_depreciation: "investing",
  lease_liabilities: "financing",
  lease_interest: "operating",
  rou_depreciation: "operating",
  fines_penalties: "operating",
  advance_tax: "operating",
  income_tax_payable: "operating",
  gift_card_liability: "operating",
  gift_card_breakage: "operating",
  loyalty_liability: "operating",
  loyalty_breakage: "operating",
  order_prepayments: "operating",
  gateway_fees: "operating",
  courier_charges: "operating",
  customer_goodwill: "operating",
  payment_dispute_losses: "operating",
  funder_receivable: "operating",
  promotion_funding_income: "operating",
  investor_payable: "operating",
  investor_profit_share: "operating",
  investor_charge_recoveries: "operating",
};

export const CASH_FORECAST_SOURCES = [
  "receivables",
  "cheques_in",
  "payables",
  "cheques_out",
  "loans",
  "recurring_expenses",
  "payroll",
] as const;

export const CASH_FORECAST_SOURCE_LABELS: Readonly<Record<CashForecastSource, string>> = {
  receivables: "Customer credit due",
  cheques_in: "Cheques received, to clear",
  payables: "Supplier bills due",
  cheques_out: "Cheques issued, to clear",
  loans: "Loan instalments",
  recurring_expenses: "Recurring expenses",
  payroll: "Payroll (last month's net pay)",
};

export const CASH_FORECAST_INFLOWS: readonly CashForecastSource[] = ["receivables", "cheques_in"];
