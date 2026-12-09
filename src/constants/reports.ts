/**
 * Zod-free constants of `schemas/reports.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/reports.ts` re-exports them.
 */
import type { Permission } from "../permissions";
import type { ReportDefinition, ReportGroup, ReportKey } from "../schemas/reports";

/**
 * The report centre (RPT-02…07, ACC-06, INV-08/09; phase 4). Every report answers the same
 * request shape and returns the same response: typed columns, rows, and totals worked out on the
 * server, so a screen, a print and an export never add anything up themselves. Saved filters
 * (RPT-09) are saved views with `screen = "report:<key>"`.
 */

export const REPORT_GROUPS = [
  "sales",
  "profit",
  "stock",
  "purchase",
  "cashier",
  "accounting",
] as const;

export const REPORT_GROUP_LABELS: Readonly<Record<ReportGroup, string>> = {
  sales: "Sales",
  profit: "Profit",
  stock: "Stock",
  purchase: "Purchases",
  cashier: "Cashiers and shifts",
  accounting: "Accounting",
};

export const REPORT_GROUP_PERMISSIONS: Readonly<Record<ReportGroup, Permission>> = {
  sales: "report.sales",
  profit: "report.profit",
  stock: "report.stock",
  purchase: "report.purchase",
  cashier: "report.cashier",
  accounting: "report.accounting",
};

/** The filters a report may take; each report says which it uses and which it needs. */
export const REPORT_FILTERS = [
  "period",
  "asOf",
  "branch",
  "groupBy",
  "category",
  "supplier",
  "variant",
  "account",
  "cashAccount",
  "cashier",
  "days",
] as const;

export const REPORTS = [
  // Sales (RPT-02)
  {
    key: "sales_summary",
    group: "sales",
    title: "Sales summary",
    description:
      "Bills, net sales, VAT, discounts and returns by day, hour, branch, counter, cashier or customer.",
    filters: ["period", "branch", "groupBy"],
    groupBy: ["day", "hour", "branch", "terminal", "cashier", "customer"],
  },
  {
    key: "sales_by_item",
    group: "sales",
    title: "Sales by product",
    description: "Quantity and value sold, and returned, by product, category or brand.",
    filters: ["period", "branch", "groupBy", "category"],
    groupBy: ["product", "category", "brand"],
  },
  {
    key: "sales_by_payment",
    group: "sales",
    title: "Sales by payment method",
    description: "What was taken by each payment method, and refunded.",
    filters: ["period", "branch"],
  },
  // Profit (RPT-03)
  {
    key: "gross_margin",
    group: "profit",
    title: "Gross margin",
    description:
      "Sales without VAT, cost of goods and margin by product, category or branch, net of returns.",
    filters: ["period", "branch", "groupBy", "category"],
    groupBy: ["product", "category", "branch"],
  },
  {
    key: "discounts",
    group: "profit",
    title: "Discounts and promotions",
    description: "What discounts, promotions and points cost.",
    filters: ["period", "branch"],
  },
  // Stock (RPT-04, INV-08, INV-09)
  {
    key: "stock_on_hand",
    group: "stock",
    title: "Stock on hand",
    description: "Quantity, average cost and value of every product held now.",
    filters: ["branch", "category"],
  },
  {
    key: "stock_valuation",
    group: "stock",
    title: "Stock valuation",
    description: "Quantity and value at weighted average cost as of any date.",
    filters: ["asOf", "branch", "category"],
  },
  {
    key: "stock_movement",
    group: "stock",
    title: "Stock movement",
    description: "Opening, in, out and closing quantity by product for a period.",
    filters: ["period", "branch", "category", "variant"],
  },
  {
    key: "stock_expiry",
    group: "stock",
    title: "Expiring stock",
    description: "Batches held that have expired or expire within the days chosen.",
    filters: ["branch", "days"],
    defaultDays: 30,
  },
  {
    key: "dead_stock",
    group: "stock",
    title: "Dead and slow stock",
    description:
      "Products held that have not sold for the days chosen, with their age since last receipt.",
    filters: ["branch", "category", "days"],
    defaultDays: 90,
  },
  {
    key: "stock_cover",
    group: "stock",
    title: "Days of cover and holding limits",
    description:
      "Days each product's stock lasts at its recent sales rate, against the branch's legal maximum holding.",
    filters: ["branch", "category", "days"],
    defaultDays: 30,
  },
  {
    key: "shrinkage",
    group: "stock",
    title: "Shrinkage",
    description: "Stock lost to adjustments, counts and destruction, at cost.",
    filters: ["period", "branch"],
  },
  // Purchases (RPT-05)
  {
    key: "purchases",
    group: "purchase",
    title: "Purchases",
    description: "Posted goods receipts and returns by supplier, product or month.",
    filters: ["period", "branch", "groupBy", "supplier"],
    groupBy: ["supplier", "product", "month"],
  },
  {
    key: "cost_history",
    group: "purchase",
    title: "Cost change history",
    description: "Every received cost of a product, with the change from the one before.",
    filters: ["period", "branch", "supplier", "variant"],
  },
  // Cashiers (RPT-06)
  {
    key: "shift_summary",
    group: "cashier",
    title: "Shift summaries",
    description: "Closed shifts: sales, refunds, expected and counted cash, variance.",
    filters: ["period", "branch", "cashier"],
  },
  {
    key: "cash_variance",
    group: "cashier",
    title: "Cash over and short",
    description: "Each cashier's shifts, cash over, short and net.",
    filters: ["period", "branch", "cashier"],
  },
  {
    key: "voids",
    group: "cashier",
    title: "Voided bills",
    description: "Bills voided after they were made, by whom and why.",
    filters: ["period", "branch", "cashier"],
  },
  {
    key: "sale_returns",
    group: "cashier",
    title: "Sales returns",
    description: "Every return: the bill, the value, the refund and the reason.",
    filters: ["period", "branch", "cashier"],
  },
  {
    key: "cashier_discounts",
    group: "cashier",
    title: "Discounts by cashier",
    description: "Line and bill discounts each cashier gave, and the approvals behind them.",
    filters: ["period", "branch", "cashier"],
  },
  {
    key: "pos_activity",
    group: "cashier",
    title: "Drawer opens and cancelled bills",
    description: "No-sale drawer opens, cancelled bills and removed lines by cashier.",
    filters: ["period", "branch", "cashier"],
  },
  // Accounting (ACC-06)
  {
    key: "profit_and_loss",
    group: "accounting",
    title: "Profit and loss",
    description:
      "Income and expenses for a period, for one branch, by branch, by month or by cost centre (departmental).",
    filters: ["period", "branch", "groupBy"],
    groupBy: ["none", "branch", "month", "cost_centre"],
  },
  {
    key: "balance_sheet",
    group: "accounting",
    title: "Balance sheet",
    description: "Assets, liabilities and equity as of a date.",
    filters: ["asOf", "branch"],
  },
  {
    key: "trial_balance",
    group: "accounting",
    title: "Trial balance",
    description: "Debits and credits of every account for a period.",
    filters: ["period", "branch"],
  },
  {
    key: "cash_book",
    group: "accounting",
    title: "Cash book",
    description: "Cash in tills and safes: every entry with the running balance.",
    filters: ["period", "branch", "cashAccount"],
  },
  {
    key: "bank_book",
    group: "accounting",
    title: "Bank book",
    description: "Bank accounts and wallets: every entry with the running balance.",
    filters: ["period", "branch", "cashAccount"],
  },
  {
    key: "general_ledger",
    group: "accounting",
    title: "General ledger",
    description: "Every line of one account with the running balance.",
    filters: ["period", "branch", "account"],
  },
  // Consolidation (FIN-06)
  {
    key: "consolidated_profit_and_loss",
    group: "accounting",
    title: "Consolidated profit and loss",
    description: "Income and expenses of every branch side by side and for the business as one.",
    filters: ["period"],
    permission: "consolidation.view",
  },
  {
    key: "consolidated_balance_sheet",
    group: "accounting",
    title: "Consolidated balance sheet",
    description:
      "Each branch's balance sheet side by side, inter-branch balances eliminated, and the business as one.",
    filters: ["asOf"],
    permission: "consolidation.view",
  },
  {
    key: "inter_branch_balances",
    group: "accounting",
    title: "Inter-branch balances",
    description: "What each branch owes the others or is owed, as of a date; they net to nil.",
    filters: ["asOf"],
    permission: "consolidation.view",
  },
] as const satisfies readonly ReportDefinition[];

export const REPORT_KEYS = REPORTS.map((report) => report.key) as unknown as readonly [
  ReportKey,
  ...ReportKey[],
];

export function reportDefinition(key: string): ReportDefinition | undefined {
  return (REPORTS as readonly ReportDefinition[]).find((report) => report.key === key);
}

export const REPORT_COLUMN_KINDS = [
  "text",
  "date",
  "datetime",
  "money",
  "qty",
  "int",
  "percent_bp",
] as const;

/** Reports return at most this many rows (the totals still cover every row). */
export const REPORT_MAX_ROWS = 5000;
