/**
 * Analytics, forecasting and performance (BIZ-01…12, SRM-06, WMS-12, HRM-09, 12, phase 7): the
 * stored values of the saved-view, forecast, KPI and commission tables. Request and response
 * schemas are added by tasks 7.12–7.14. ABC classes are in `warehouse.ts` (`ABC_CLASSES`).
 * Stored values: add new ones, never rename one.
 */
import { z } from "zod";
import { addBusinessDays, businessDaysBetween } from "../dates";
import { SALE_CHANNELS, type SaleChannel } from "../pricing/constants";
import { businessDateSchema, idSchema, listQuerySchema, textSchema } from "./common";
import type { ReportColumnKind } from "./reports";

/** BIZ-04: demand variability. */
export const XYZ_CLASSES = ["X", "Y", "Z"] as const;
export type XyzClass = (typeof XYZ_CLASSES)[number];

/** BIZ-11 */
export const FORECAST_EVENT_KINDS = [
  "festival",
  "promotion",
  "holiday",
  "weather",
  "other",
] as const;
export type ForecastEventKind = (typeof FORECAST_EVENT_KINDS)[number];

/** BIZ-10 */
export const KPI_SUBJECTS = [
  "business",
  "branch",
  "staff",
  "supplier",
  "warehouse",
  "category",
] as const;
export type KpiSubject = (typeof KPI_SUBJECTS)[number];
export const KPI_PERIODS = ["day", "week", "month", "quarter", "year"] as const;
export type KpiPeriod = (typeof KPI_PERIODS)[number];

/** HRM-12 */
export const COMMISSION_BASES = ["net_sales", "gross_margin", "quantity"] as const;
export type CommissionBasis = (typeof COMMISSION_BASES)[number];
export const COMMISSION_BASIS_LABELS: Readonly<Record<CommissionBasis, string>> = {
  net_sales: "Net sales",
  gross_margin: "Gross margin",
  quantity: "Quantity sold",
};

// Reporting store and analytics workspace (BIZ-01, 02; task 7.12, D-174) ------------------------

/** The summary tables the workspace reads (refreshed by the `fact-refresh` job). */
export const ANALYTICS_DATASETS = ["sales", "baskets", "stock"] as const;
export type AnalyticsDataset = (typeof ANALYTICS_DATASETS)[number];
export const ANALYTICS_DATASET_LABELS: Readonly<Record<AnalyticsDataset, string>> = {
  sales: "Sales and margin by product",
  baskets: "Bills and baskets",
  stock: "Stock on hand and value",
};

export interface AnalyticsMeasureDefinition {
  readonly label: string;
  readonly kind: ReportColumnKind;
  /** Cost, margin and stock value need `report.profit`. */
  readonly needsCost: boolean;
}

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
export type AnalyticsDimension = (typeof ANALYTICS_DIMENSIONS)[number];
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
const MAX_FILTER_IDS = 50;
const MAX_MEASURES = 12;
const MAX_DIMENSIONS = 3;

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

const idList = z.array(idSchema).min(1).max(MAX_FILTER_IDS).optional();

const analyticsShape = {
  dataset: z.enum(ANALYTICS_DATASETS),
  measures: z.array(z.string().min(1).max(40)).min(1).max(MAX_MEASURES),
  dimensions: z.array(z.enum(ANALYTICS_DIMENSIONS)).max(MAX_DIMENSIONS).default([]),
  filters: z
    .strictObject({
      branchIds: idList,
      regionIds: idList,
      /** A category matches its own products and those of every category below it. */
      categoryIds: idList,
      brandIds: idList,
      variantIds: idList,
      channels: z.array(z.enum(SALE_CHANNELS)).min(1).max(SALE_CHANNELS.length).optional(),
    })
    .default({}),
  sort: z
    .strictObject({
      /** A measure or a dimension of the query. */
      key: z.string().min(1).max(40),
      direction: z.enum(["asc", "desc"]).default("desc"),
    })
    .nullable()
    .default(null),
  limit: z.int().min(1).max(ANALYTICS_MAX_ROWS).default(1000),
};

type AnalyticsShape = z.output<z.ZodObject<typeof analyticsShape>>;

/** Measures and dimensions must belong to the dataset; sort must name one of them. */
function checkShape(query: AnalyticsShape, context: z.core.$RefinementCtx): void {
  const unknown = query.measures.filter((measure) => !measureDefinition(query.dataset, measure));
  if (unknown.length > 0) {
    context.addIssue({
      code: "custom",
      path: ["measures"],
      message: `Not a measure of ${query.dataset}: ${unknown.join(", ")}`,
    });
  }
  if (new Set(query.measures).size !== query.measures.length) {
    context.addIssue({ code: "custom", path: ["measures"], message: "A measure is listed twice" });
  }
  const allowed = ANALYTICS_DATASET_DIMENSIONS[query.dataset];
  const wrong = query.dimensions.filter((dimension) => !allowed.includes(dimension));
  if (wrong.length > 0) {
    context.addIssue({
      code: "custom",
      path: ["dimensions"],
      message: `${query.dataset} cannot be cut by ${wrong.join(", ")}`,
    });
  }
  if (new Set(query.dimensions).size !== query.dimensions.length) {
    context.addIssue({
      code: "custom",
      path: ["dimensions"],
      message: "A dimension is listed twice",
    });
  }
  if (query.dataset !== "sales" && query.dataset !== "baskets" && query.filters.channels) {
    context.addIssue({
      code: "custom",
      path: ["filters", "channels"],
      message: "Stock has no channel",
    });
  }
  if (
    query.sort &&
    !query.measures.includes(query.sort.key) &&
    !query.dimensions.some((dimension) => dimension === query.sort?.key)
  ) {
    context.addIssue({
      code: "custom",
      path: ["sort", "key"],
      message: "Sort by a measure or dimension of the query",
    });
  }
}

/** BIZ-02: one question to the reporting store. */
export const analyticsQueryBodySchema = z
  .strictObject({ ...analyticsShape, from: businessDateSchema, to: businessDateSchema })
  .superRefine((query, context) => {
    checkShape(query, context);
    if (query.to < query.from) {
      context.addIssue({
        code: "custom",
        path: ["to"],
        message: "The period ends before it starts",
      });
    } else if (businessDaysBetween(query.from, query.to) >= ANALYTICS_MAX_DAYS) {
      context.addIssue({
        code: "custom",
        path: ["from"],
        message: `Ask for at most ${ANALYTICS_MAX_DAYS} days at a time`,
      });
    }
  });
export type AnalyticsQuery = z.output<typeof analyticsQueryBodySchema>;

/** The saved question of a scheduled email: the query without its dates (the period gives them). */
export const analyticsSavedQuerySchema = z
  .strictObject(analyticsShape)
  .superRefine((query, context) => checkShape(query, context));
export type AnalyticsSavedQuery = z.output<typeof analyticsSavedQuerySchema>;

export interface AnalyticsKeyDto {
  /** The id (branch, product …) or the period start (`2026-12-01`); null = none (no brand). */
  readonly id: string | null;
  readonly label: string;
}

export interface AnalyticsResultDto {
  readonly dataset: AnalyticsDataset;
  readonly from: string;
  readonly to: string;
  readonly dimensions: readonly { readonly key: AnalyticsDimension; readonly label: string }[];
  readonly measures: readonly {
    readonly key: string;
    readonly label: string;
    readonly kind: ReportColumnKind;
  }[];
  readonly rows: readonly {
    readonly keys: Readonly<Partial<Record<AnalyticsDimension, AnalyticsKeyDto>>>;
    readonly values: Readonly<Record<string, number | null>>;
  }[];
  /** Over every row that matched, not only those returned. */
  readonly totals: Readonly<Record<string, number | null>>;
  readonly totalRows: number;
  readonly truncated: boolean;
  /** The last business date the store holds for the dataset (null = never refreshed). */
  readonly refreshedThrough: string | null;
}

export const ANALYTICS_PERIODS = [
  "yesterday",
  "last_7_days",
  "last_week",
  "month_to_date",
  "last_month",
  "last_30_days",
] as const;
export type AnalyticsPeriod = (typeof ANALYTICS_PERIODS)[number];
export const ANALYTICS_PERIOD_LABELS: Readonly<Record<AnalyticsPeriod, string>> = {
  yesterday: "Yesterday",
  last_7_days: "Last 7 days",
  last_week: "Last week (Saturday to Friday)",
  month_to_date: "This month to yesterday",
  last_month: "Last month",
  last_30_days: "Last 30 days",
};

export const ANALYTICS_FREQUENCIES = ["daily", "weekly", "monthly"] as const;
export type AnalyticsFrequency = (typeof ANALYTICS_FREQUENCIES)[number];

const MAX_RECIPIENTS = 20;
const LAST_SAFE_MONTH_DAY = 28;
const LAST_WEEKDAY = 6;

const scheduleShape = {
  name: textSchema(80),
  query: analyticsSavedQuerySchema,
  period: z.enum(ANALYTICS_PERIODS),
  frequency: z.enum(ANALYTICS_FREQUENCIES),
  /** Weekly: 0 = Sunday … 6 = Saturday. */
  weekday: z.int().min(0).max(LAST_WEEKDAY).nullable().default(null),
  /** Monthly: day 1–28. */
  monthDay: z.int().min(1).max(LAST_SAFE_MONTH_DAY).nullable().default(null),
  recipients: z
    .array(z.email().max(120))
    .min(1)
    .max(MAX_RECIPIENTS)
    .refine((list) => new Set(list.map((email) => email.toLowerCase())).size === list.length, {
      error: "An address is listed twice",
    }),
  isActive: z.boolean().default(true),
};

function checkTiming(
  schedule: { frequency?: AnalyticsFrequency; weekday?: number | null; monthDay?: number | null },
  context: z.core.$RefinementCtx,
): void {
  if (schedule.frequency === "weekly" && (schedule.weekday ?? null) === null) {
    context.addIssue({ code: "custom", path: ["weekday"], message: "Choose the day of the week" });
  }
  if (schedule.frequency === "monthly" && (schedule.monthDay ?? null) === null) {
    context.addIssue({
      code: "custom",
      path: ["monthDay"],
      message: "Choose the day of the month",
    });
  }
}

/** BIZ-02: a saved question e-mailed as a spreadsheet on a schedule. */
export const analyticsScheduleBodySchema = z
  .strictObject({ id: idSchema, ...scheduleShape })
  .superRefine((body, context) => checkTiming(body, context));

export const updateAnalyticsScheduleBodySchema = z
  .strictObject({
    name: scheduleShape.name.optional(),
    query: analyticsSavedQuerySchema.optional(),
    period: scheduleShape.period.optional(),
    frequency: scheduleShape.frequency.optional(),
    weekday: z.int().min(0).max(LAST_WEEKDAY).nullable().optional(),
    monthDay: z.int().min(1).max(LAST_SAFE_MONTH_DAY).nullable().optional(),
    recipients: scheduleShape.recipients.optional(),
    isActive: z.boolean().optional(),
  })
  .refine((body) => Object.keys(body).length > 0, { error: "Nothing to change" });

export const analyticsScheduleListQuerySchema = listQuerySchema({
  sort: ["name", "nextRunOn"],
  defaultSort: "name",
  filters: { active: z.stringbool().optional(), mine: z.stringbool().optional() },
});

export const ANALYTICS_RUN_STATUSES = ["sent", "failed", "skipped"] as const;
export type AnalyticsRunStatus = (typeof ANALYTICS_RUN_STATUSES)[number];

export interface AnalyticsScheduleDto {
  readonly id: string;
  readonly name: string;
  readonly query: AnalyticsSavedQuery;
  readonly period: AnalyticsPeriod;
  readonly frequency: AnalyticsFrequency;
  readonly weekday: number | null;
  readonly monthDay: number | null;
  readonly recipients: readonly string[];
  readonly isActive: boolean;
  readonly owner: { readonly id: string; readonly name: string };
  readonly nextRunOn: string;
  readonly lastRun: {
    readonly runOn: string;
    readonly status: AnalyticsRunStatus;
    readonly rows: number;
    readonly error: string | null;
    readonly at: string;
  } | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface AnalyticsScheduleRunDto {
  readonly id: string;
  readonly runOn: string;
  readonly status: AnalyticsRunStatus;
  readonly from: string;
  readonly to: string;
  readonly rows: number;
  readonly error: string | null;
  /** The message log entries, one per recipient that was tried. */
  readonly messageIds: readonly string[];
  readonly at: string;
}

export interface AnalyticsSendResultDto {
  readonly from: string;
  readonly to: string;
  readonly rows: number;
  readonly sent: number;
  readonly failed: number;
}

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

/** Rebuild the store for a range (backfill or after a correction). */
export const analyticsRefreshBodySchema = z
  .strictObject({ from: businessDateSchema, to: businessDateSchema })
  .refine((body) => body.to >= body.from, {
    error: "The period ends before it starts",
    path: ["to"],
  })
  .refine((body) => businessDaysBetween(body.from, body.to) < ANALYTICS_MAX_DAYS, {
    error: `Refresh at most ${ANALYTICS_MAX_DAYS} days at a time`,
    path: ["from"],
  });

export interface AnalyticsRefreshResultDto {
  readonly from: string;
  readonly to: string;
  readonly days: number;
  readonly salesRows: number;
  readonly basketRows: number;
  readonly stockRows: number;
}

export interface AnalyticsStatusDto {
  readonly datasets: readonly {
    readonly dataset: AnalyticsDataset;
    readonly label: string;
    readonly refreshedThrough: string | null;
    readonly refreshedAt: string | null;
    readonly rows: number;
  }[];
}
