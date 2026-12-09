/**
 * Zod-free constants of `schemas/analytics.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/analytics.ts` re-exports them.
 */
import { addBusinessDays } from "../dates";
import type { SaleChannel } from "../pricing/constants";
import type {
  AnalyticsDataset,
  AnalyticsDimension,
  AnalyticsFrequency,
  AnalyticsMeasureDefinition,
  AnalyticsPeriod,
  AssortmentAction,
  ChurnRisk,
  CommissionBasis,
  CommissionMethod,
  ElasticityHint,
  ForecastEventKind,
  KpiKey,
  KpiPeriod,
  KpiSubject,
  LossIndicator,
} from "../schemas/analytics";
import type { ReportColumnKind } from "../schemas/reports";

/** BIZ-04: demand variability. */
export const XYZ_CLASSES = ["X", "Y", "Z"] as const;

/** BIZ-11 */
export const FORECAST_EVENT_KINDS = [
  "festival",
  "promotion",
  "holiday",
  "weather",
  "other",
] as const;

/** BIZ-10 */
export const KPI_SUBJECTS = [
  "business",
  "branch",
  "staff",
  "supplier",
  "warehouse",
  "category",
] as const;

export const KPI_PERIODS = ["day", "week", "month", "quarter", "year"] as const;

/** HRM-12 */
export const COMMISSION_BASES = ["net_sales", "gross_margin", "quantity"] as const;

export const COMMISSION_BASIS_LABELS: Readonly<Record<CommissionBasis, string>> = {
  net_sales: "Net sales",
  gross_margin: "Gross margin",
  quantity: "Quantity sold",
};

// Reporting store and analytics workspace (BIZ-01, 02; task 7.12, D-174) ------------------------

/** The summary tables the workspace reads (refreshed by the `fact-refresh` job). */
export const ANALYTICS_DATASETS = ["sales", "baskets", "stock"] as const;

export const ANALYTICS_DATASET_LABELS: Readonly<Record<AnalyticsDataset, string>> = {
  sales: "Sales and margin by product",
  baskets: "Bills and baskets",
  stock: "Stock on hand and value",
};

export const ANALYTICS_MEASURES = {
  sales: {
    qtyMilli: { label: "Quantity sold", kind: "qty", needsCost: false },
    grossPaisa: { label: "Gross sales (before discounts)", kind: "money", needsCost: false },
    discountPaisa: { label: "Discounts", kind: "money", needsCost: false },
    netPaisa: { label: "Net sales (VAT included)", kind: "money", needsCost: false },
    returnsQtyMilli: { label: "Quantity returned", kind: "qty", needsCost: false },
    returnsPaisa: { label: "Returns (VAT included)", kind: "money", needsCost: false },
    netOfReturnsPaisa: { label: "Net of returns", kind: "money", needsCost: false },
    vatPaisa: { label: "VAT (net of returns)", kind: "money", needsCost: false },
    salesExVatPaisa: {
      label: "Sales excluding VAT (net of returns)",
      kind: "money",
      needsCost: false,
    },
    costPaisa: { label: "Cost of goods (net of returns)", kind: "money", needsCost: true },
    marginPaisa: { label: "Gross margin", kind: "money", needsCost: true },
    marginBp: { label: "Margin %", kind: "percent_bp", needsCost: true },
    lines: { label: "Bill lines", kind: "int", needsCost: false },
  },
  baskets: {
    bills: { label: "Bills", kind: "int", needsCost: false },
    itemsMilli: { label: "Items sold", kind: "qty", needsCost: false },
    netPaisa: { label: "Net sales (VAT included)", kind: "money", needsCost: false },
    avgBasketPaisa: { label: "Average bill", kind: "money", needsCost: false },
    avgItemsMilli: { label: "Average items per bill", kind: "qty", needsCost: false },
  },
  stock: {
    onHandMilli: { label: "On hand", kind: "qty", needsCost: false },
    valuePaisa: { label: "Stock value at cost", kind: "money", needsCost: true },
    skus: { label: "SKUs in stock", kind: "int", needsCost: false },
  },
} as const satisfies Record<AnalyticsDataset, Record<string, AnalyticsMeasureDefinition>>;

export const ANALYTICS_DIMENSIONS = [
  "day",
  "week",
  "month",
  "branch",
  "region",
  "department",
  "category",
  "brand",
  "product",
  "channel",
] as const;

export const ANALYTICS_DIMENSION_LABELS: Readonly<Record<AnalyticsDimension, string>> = {
  day: "Day",
  week: "Week (from Saturday)",
  month: "Month",
  branch: "Branch",
  region: "Region",
  department: "Department (top category)",
  category: "Category",
  brand: "Brand",
  product: "Product",
  channel: "Sales channel",
};

/** The dimensions each dataset can be cut by. */
export const ANALYTICS_DATASET_DIMENSIONS: Readonly<
  Record<AnalyticsDataset, readonly AnalyticsDimension[]>
> = {
  sales: ANALYTICS_DIMENSIONS,
  baskets: ["day", "week", "month", "branch", "region", "channel"],
  stock: ["day", "week", "month", "branch", "region", "department", "category", "brand", "product"],
};

export const ANALYTICS_MAX_DAYS = 731;

export const ANALYTICS_MAX_ROWS = 5000;

/** How the `channel` dimension labels its values. */
export const ANALYTICS_CHANNEL_LABELS: Readonly<Record<SaleChannel, string>> = {
  pos: "Shop till",
  online: "Online orders",
  b2b: "Business (B2B)",
};

export function measuresOf(dataset: AnalyticsDataset): readonly string[] {
  return Object.keys(ANALYTICS_MEASURES[dataset]);
}

export function measureDefinition(
  dataset: AnalyticsDataset,
  measure: string,
): AnalyticsMeasureDefinition | null {
  const table: Readonly<Record<string, AnalyticsMeasureDefinition>> = ANALYTICS_MEASURES[dataset];
  return Object.hasOwn(table, measure) ? (table[measure] ?? null) : null;
}

export const ANALYTICS_PERIODS = [
  "yesterday",
  "last_7_days",
  "last_week",
  "month_to_date",
  "last_month",
  "last_30_days",
] as const;

export const ANALYTICS_PERIOD_LABELS: Readonly<Record<AnalyticsPeriod, string>> = {
  yesterday: "Yesterday",
  last_7_days: "Last 7 days",
  last_week: "Last week (Saturday to Friday)",
  month_to_date: "This month to yesterday",
  last_month: "Last month",
  last_30_days: "Last 30 days",
};

export const ANALYTICS_FREQUENCIES = ["daily", "weekly", "monthly"] as const;

export const ANALYTICS_RUN_STATUSES = ["sent", "failed", "skipped"] as const;

const SATURDAY_SHIFT = 1;

const WEEK_DAYS = 7;

const MONTH_WINDOW_DAYS = 30;

const DAYS_TO_NEXT_MONTH = 4;

/** The Saturday that starts the week of a date (the Bangladesh working week). */
export function weekStartOf(date: string): string {
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  return addBusinessDays(date, -((weekday + SATURDAY_SHIFT) % WEEK_DAYS));
}

function monthStartOf(date: string): string {
  return `${date.slice(0, 7)}-01`;
}

/**
 * The dates a scheduled email covers when it runs on `runOn`: always whole days before the run
 * day, so every figure comes from a finished, refreshed day.
 */
export function analyticsPeriodRange(
  period: AnalyticsPeriod,
  runOn: string,
): { readonly from: string; readonly to: string } {
  const yesterday = addBusinessDays(runOn, -1);
  switch (period) {
    case "yesterday":
      return { from: yesterday, to: yesterday };
    case "last_7_days":
      return { from: addBusinessDays(runOn, -WEEK_DAYS), to: yesterday };
    case "last_30_days":
      return { from: addBusinessDays(runOn, -MONTH_WINDOW_DAYS), to: yesterday };
    case "last_week": {
      const thisWeek = weekStartOf(runOn);
      return { from: addBusinessDays(thisWeek, -WEEK_DAYS), to: addBusinessDays(thisWeek, -1) };
    }
    case "month_to_date":
      return { from: monthStartOf(yesterday), to: yesterday };
    case "last_month": {
      const lastDay = addBusinessDays(monthStartOf(runOn), -1);
      return { from: monthStartOf(lastDay), to: lastDay };
    }
  }
}

/** The first day after `after` on which a schedule sends. */
export function nextAnalyticsRunOn(
  schedule: {
    readonly frequency: AnalyticsFrequency;
    readonly weekday: number | null;
    readonly monthDay: number | null;
  },
  after: string,
): string {
  const next = addBusinessDays(after, 1);
  if (schedule.frequency === "daily") return next;
  if (schedule.frequency === "weekly") {
    const weekday = new Date(`${next}T00:00:00Z`).getUTCDay();
    return addBusinessDays(next, ((schedule.weekday ?? 0) - weekday + WEEK_DAYS) % WEEK_DAYS);
  }
  const day = String(schedule.monthDay ?? 1).padStart(2, "0");
  const thisMonth = `${next.slice(0, 7)}-${day}`;
  if (thisMonth >= next) return thisMonth;
  const following = addBusinessDays(`${next.slice(0, 7)}-28`, DAYS_TO_NEXT_MONTH);
  return `${following.slice(0, 7)}-${day}`;
}

// Demand forecast, assortment classes and basket affinity (BIZ-03…05; task 7.13, D-175) --------

/** The forecast method stored with each row, so a later model can be told apart. */
export const FORECAST_MODEL = "weekday-ma-1";

export const FORECAST_EVENT_KIND_LABELS: Readonly<Record<ForecastEventKind, string>> = {
  festival: "Festival (Eid, Puja, Pohela Boishakh)",
  promotion: "Campaign or promotion",
  holiday: "Public holiday",
  weather: "Weather (flood, heat, cold spell)",
  other: "Other",
};

/** BIZ-04: what the assortment review suggests for a product at a branch. */
export const ASSORTMENT_ACTIONS = ["expand", "keep", "review", "delist"] as const;

export const ASSORTMENT_ACTION_LABELS: Readonly<Record<AssortmentAction, string>> = {
  expand: "Expand: give it more space and stock",
  keep: "Keep",
  review: "Review: erratic or thin margin",
  delist: "Delist: slow, erratic and low value",
};

/** BIZ-06: who or what the exception scores are worked out for. */
export const LOSS_SUBJECTS = ["cashier", "terminal", "branch"] as const;

/** The exception indicators, each a rate compared with everyone in view. */
export const LOSS_INDICATORS = [
  "voids",
  "cancelledBills",
  "removedLines",
  "noSales",
  "priceOverrides",
  "negativeStock",
  "returns",
  "manualDiscounts",
  "cashShort",
] as const;

/** What an indicator is counted against: bills (a count) or sales (an amount in paisa). */
export const LOSS_INDICATOR_BASES: Readonly<Record<LossIndicator, "bills" | "sales">> = {
  voids: "bills",
  cancelledBills: "bills",
  removedLines: "bills",
  noSales: "bills",
  priceOverrides: "bills",
  negativeStock: "bills",
  returns: "sales",
  manualDiscounts: "sales",
  cashShort: "sales",
};

export const LOSS_INDICATOR_LABELS: Readonly<Record<LossIndicator, string>> = {
  voids: "Bills voided after payment",
  cancelledBills: "Bills cancelled before payment",
  removedLines: "Lines removed from a bill",
  noSales: "Drawer opened without a sale",
  priceOverrides: "Price overrides",
  negativeStock: "Lines sold below zero stock",
  returns: "Returns, against sales",
  manualDiscounts: "Manual discounts, against sales",
  cashShort: "Cash short at shift close, against sales",
};

/** BIZ-07: like-for-like against the same days a year earlier, or the period just before. */
export const COMPARE_WITH = ["previous_year", "previous_period"] as const;

export const ELASTICITY_HINTS = ["elastic", "inelastic", "no_effect", "too_early"] as const;

export const ELASTICITY_HINT_LABELS: Readonly<Record<ElasticityHint, string>> = {
  elastic: "Price-sensitive: sales moved more than the price",
  inelastic: "Not very price-sensitive: sales moved less than the price",
  no_effect: "No clear effect of the price on sales",
  too_early: "Fewer than 7 days since the change",
};

export const CHURN_RISKS = ["low", "medium", "high", "lost"] as const;

export const CHURN_RISK_LABELS: Readonly<Record<ChurnRisk, string>> = {
  low: "Buying as usual",
  medium: "Overdue: later than 1.5 × their usual gap",
  high: "At risk: later than 3 × their usual gap",
  lost: "Lost: no purchase in a year",
};

/** BIZ-10: what a KPI target can measure, per subject (supplier and warehouse KPIs: 7.14, D-177). */
export const KPI_KEYS = [
  "net_sales",
  "gross_margin",
  "margin_bp",
  "bills",
  "avg_basket",
  "items_per_bill",
  "sales_per_hour",
  "on_time_bp",
  "fill_rate_bp",
  "pick_accuracy_bp",
] as const;

export const KPI_KEY_LABELS: Readonly<Record<KpiKey, string>> = {
  net_sales: "Net sales",
  gross_margin: "Gross margin",
  margin_bp: "Margin %",
  bills: "Bills",
  avg_basket: "Average bill",
  items_per_bill: "Items per bill",
  sales_per_hour: "Sales per hour on shift",
  on_time_bp: "On-time delivery",
  fill_rate_bp: "Fill rate",
  pick_accuracy_bp: "Pick accuracy",
};

export const KPI_KEY_KINDS: Readonly<Record<KpiKey, ReportColumnKind>> = {
  net_sales: "money",
  gross_margin: "money",
  margin_bp: "percent_bp",
  bills: "int",
  avg_basket: "money",
  items_per_bill: "qty",
  sales_per_hour: "money",
  on_time_bp: "percent_bp",
  fill_rate_bp: "percent_bp",
  pick_accuracy_bp: "percent_bp",
};

/** Totals that build up over the period (judged by pace); the rest are averages. */
export const KPI_CUMULATIVE: readonly KpiKey[] = ["net_sales", "gross_margin", "bills"];

const SALES_KPIS: readonly KpiKey[] = [
  "net_sales",
  "gross_margin",
  "margin_bp",
  "bills",
  "avg_basket",
  "items_per_bill",
];

export const KPI_SUBJECT_KEYS: Readonly<Record<KpiSubject, readonly KpiKey[]>> = {
  business: SALES_KPIS,
  branch: SALES_KPIS,
  category: ["net_sales", "gross_margin", "margin_bp"],
  staff: ["net_sales", "bills", "avg_basket", "items_per_bill", "sales_per_hour"],
  /** SRM-06 (7.14): the supplier's deliveries. */
  supplier: ["on_time_bp", "fill_rate_bp"],
  /** WMS-12 (7.14): the warehouse branch's picking. */
  warehouse: ["fill_rate_bp", "pick_accuracy_bp"],
};

/** Subjects whose targets may be narrowed to one branch (branch and warehouse targets are one). */
export const KPI_BRANCH_SUBJECTS: readonly KpiSubject[] = ["category", "staff", "supplier"];

export const KPI_STATUSES = ["on_track", "at_risk", "behind", "met", "missed"] as const;

/** The first and last day of the KPI period that contains a date (weeks start on Saturday). */
export function kpiPeriodRange(
  period: KpiPeriod,
  date: string,
): { readonly startsOn: string; readonly endsOn: string } {
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7));
  const iso = (y: number, m: number) => `${String(y)}-${String(m).padStart(2, "0")}-01`;
  const monthsSpan = (startMonth: number, length: number) => {
    const startsOn = iso(year, startMonth);
    const after = startMonth + length;
    const next = after > 12 ? iso(year + 1, after - 12) : iso(year, after);
    return { startsOn, endsOn: addBusinessDays(next, -1) };
  };
  switch (period) {
    case "day":
      return { startsOn: date, endsOn: date };
    case "week": {
      const startsOn = weekStartOf(date);
      return { startsOn, endsOn: addBusinessDays(startsOn, WEEK_DAYS - 1) };
    }
    case "month":
      return monthsSpan(month, 1);
    case "quarter":
      return monthsSpan(month - ((month - 1) % 3), 3);
    case "year":
      return monthsSpan(1, 12);
  }
}

// Commission and incentive schemes (HRM-09; task 7.14 part 2, D-178) ------------------------------

/** How the tiers apply: the tier reached pays on everything, or each slice at its own tier. */
export const COMMISSION_METHODS = ["whole", "marginal"] as const;

export const COMMISSION_METHOD_LABELS: Readonly<Record<CommissionMethod, string>> = {
  whole: "The tier reached pays on the whole amount",
  marginal: "Each slice pays at its own tier",
};

// Promotion and campaign effectiveness (MKT-09; task 7.14 part 2b, D-179) ------------------------

/** Days before a promotion starts that its products' normal sales are measured over. */
export const PROMOTION_BASELINE_DAYS = 28;
