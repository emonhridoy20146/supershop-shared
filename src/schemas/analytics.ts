/**
 * Analytics, forecasting and performance (BIZ-01…12, SRM-06, WMS-12, HRM-09, 12, phase 7): the
 * stored values of the saved-view, forecast, KPI and commission tables. Request and response
 * schemas are added by tasks 7.12–7.14. ABC classes are in `warehouse.ts` (`ABC_CLASSES`).
 * Stored values: add new ones, never rename one.
 */
import { z } from "zod";
import { businessDaysBetween } from "../dates";
import { divRoundHalfUp } from "../money";
import { SALE_CHANNELS, type SaleChannel } from "../pricing/constants";
import {
  businessDateSchema,
  idSchema,
  listQuerySchema,
  nullableTextSchema,
  textSchema,
} from "./common";
import {
  type ConfirmedDates,
  type EventOccurrence,
  type ForecastEventRule,
  type StandardForecastEventKey,
  forecastEventRuleShape,
  forecastUpliftSchema,
  ruleProblems,
} from "./event-calendar";
import { yearMonthSchema } from "./finance";
import type { MessageChannel } from "./integrations";
import type { PromotionType } from "./promotions";
import type { ReportColumnKind } from "./reports";
import { ABC_CLASSES, type AbcClass } from "./warehouse";
import {
  ANALYTICS_DATASETS,
  ANALYTICS_DATASET_DIMENSIONS,
  ANALYTICS_DIMENSIONS,
  ANALYTICS_FREQUENCIES,
  ANALYTICS_MAX_DAYS,
  ANALYTICS_MAX_ROWS,
  ANALYTICS_PERIODS,
  ASSORTMENT_ACTIONS,
  CHURN_RISKS,
  COMMISSION_BASES,
  COMMISSION_METHODS,
  COMPARE_WITH,
  FORECAST_EVENT_KINDS,
  KPI_BRANCH_SUBJECTS,
  KPI_KEYS,
  KPI_KEY_LABELS,
  KPI_PERIODS,
  KPI_STATUSES,
  KPI_SUBJECTS,
  KPI_SUBJECT_KEYS,
  LOSS_SUBJECTS,
  XYZ_CLASSES,
  measureDefinition,
  type ANALYTICS_RUN_STATUSES,
  type ELASTICITY_HINTS,
  type LOSS_INDICATORS,
} from "../constants/analytics";
export {
  ANALYTICS_CHANNEL_LABELS,
  ANALYTICS_DATASETS,
  ANALYTICS_DATASET_DIMENSIONS,
  ANALYTICS_DATASET_LABELS,
  ANALYTICS_DIMENSIONS,
  ANALYTICS_DIMENSION_LABELS,
  ANALYTICS_FREQUENCIES,
  ANALYTICS_MAX_DAYS,
  ANALYTICS_MAX_ROWS,
  ANALYTICS_MEASURES,
  ANALYTICS_PERIODS,
  ANALYTICS_PERIOD_LABELS,
  ANALYTICS_RUN_STATUSES,
  ASSORTMENT_ACTIONS,
  ASSORTMENT_ACTION_LABELS,
  CHURN_RISKS,
  CHURN_RISK_LABELS,
  COMMISSION_BASES,
  COMMISSION_BASIS_LABELS,
  COMMISSION_METHODS,
  COMMISSION_METHOD_LABELS,
  COMPARE_WITH,
  ELASTICITY_HINTS,
  ELASTICITY_HINT_LABELS,
  FORECAST_EVENT_KINDS,
  FORECAST_EVENT_KIND_LABELS,
  FORECAST_MODEL,
  KPI_BRANCH_SUBJECTS,
  KPI_CUMULATIVE,
  KPI_KEYS,
  KPI_KEY_KINDS,
  KPI_KEY_LABELS,
  KPI_PERIODS,
  KPI_STATUSES,
  KPI_SUBJECTS,
  KPI_SUBJECT_KEYS,
  LOSS_INDICATORS,
  LOSS_INDICATOR_BASES,
  LOSS_INDICATOR_LABELS,
  LOSS_SUBJECTS,
  PROMOTION_BASELINE_DAYS,
  XYZ_CLASSES,
  analyticsPeriodRange,
  kpiPeriodRange,
  measureDefinition,
  measuresOf,
  nextAnalyticsRunOn,
  weekStartOf,
} from "../constants/analytics";
export type XyzClass = (typeof XYZ_CLASSES)[number];
export type ForecastEventKind = (typeof FORECAST_EVENT_KINDS)[number];
export type KpiSubject = (typeof KPI_SUBJECTS)[number];
export type KpiPeriod = (typeof KPI_PERIODS)[number];
export type CommissionBasis = (typeof COMMISSION_BASES)[number];
export type AnalyticsDataset = (typeof ANALYTICS_DATASETS)[number];

export interface AnalyticsMeasureDefinition {
  readonly label: string;
  readonly kind: ReportColumnKind;
  /** Cost, margin and stock value need `report.profit`. */
  readonly needsCost: boolean;
}
export type AnalyticsDimension = (typeof ANALYTICS_DIMENSIONS)[number];
const MAX_FILTER_IDS = 50;
const MAX_MEASURES = 12;
const MAX_DIMENSIONS = 3;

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
export type AnalyticsPeriod = (typeof ANALYTICS_PERIODS)[number];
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

/** A planned event that lifts or lowers demand (BIZ-03, 11): Eid, Puja, a holiday, a campaign. */
export const forecastEventBodySchema = z
  .strictObject({
    id: idSchema,
    name: textSchema(80),
    kind: z.enum(FORECAST_EVENT_KINDS),
    /** BIZ-11 (D-214): how the event recurs; `once` keeps the dates below. */
    recurrence: forecastEventRuleShape.recurrence.default("once"),
    startsOn: forecastEventRuleShape.startsOn.default(null),
    endsOn: forecastEventRuleShape.endsOn.default(null),
    hijriMonth: forecastEventRuleShape.hijriMonth.default(null),
    hijriDay: forecastEventRuleShape.hijriDay.default(null),
    month: forecastEventRuleShape.month.default(null),
    dayOfMonth: forecastEventRuleShape.dayOfMonth.default(null),
    lengthDays: forecastEventRuleShape.lengthDays.default(null),
    /** Change in demand on the event's days: +3000 = 30 % more, −5000 = half. */
    upliftBp: forecastUpliftSchema,
    /** BIZ-12: the build-up before and the wind-down after. */
    rampUpDays: forecastEventRuleShape.rampUpDays.default(0),
    rampUpBp: forecastEventRuleShape.rampUpBp.default(0),
    rampDownDays: forecastEventRuleShape.rampDownDays.default(0),
    rampDownBp: forecastEventRuleShape.rampDownBp.default(0),
    /** Null: every branch. */
    branchIds: z.array(idSchema).min(1).max(MAX_FILTER_IDS).nullable().default(null),
    /** Null: every product; a category takes in the categories below it. */
    categoryIds: z.array(idSchema).min(1).max(MAX_FILTER_IDS).nullable().default(null),
    note: nullableTextSchema(500).default(null),
    isActive: z.boolean().default(true),
  })
  .superRefine((event, ctx) => {
    ruleProblems(event).forEach((problem) => {
      ctx.addIssue({ code: "custom", message: problem.message, path: [problem.path] });
    });
  });

/** Changes; the event's rule as a whole is checked again after they apply. */
export const updateForecastEventBodySchema = z
  .strictObject({
    name: textSchema(80).optional(),
    kind: z.enum(FORECAST_EVENT_KINDS).optional(),
    recurrence: forecastEventRuleShape.recurrence.optional(),
    startsOn: forecastEventRuleShape.startsOn.optional(),
    endsOn: forecastEventRuleShape.endsOn.optional(),
    hijriMonth: forecastEventRuleShape.hijriMonth.optional(),
    hijriDay: forecastEventRuleShape.hijriDay.optional(),
    month: forecastEventRuleShape.month.optional(),
    dayOfMonth: forecastEventRuleShape.dayOfMonth.optional(),
    lengthDays: forecastEventRuleShape.lengthDays.optional(),
    upliftBp: forecastUpliftSchema.optional(),
    rampUpDays: forecastEventRuleShape.rampUpDays.optional(),
    rampUpBp: forecastEventRuleShape.rampUpBp.optional(),
    rampDownDays: forecastEventRuleShape.rampDownDays.optional(),
    rampDownBp: forecastEventRuleShape.rampDownBp.optional(),
    branchIds: z.array(idSchema).min(1).max(MAX_FILTER_IDS).nullable().optional(),
    categoryIds: z.array(idSchema).min(1).max(MAX_FILTER_IDS).nullable().optional(),
    note: nullableTextSchema(500).optional(),
    isActive: z.boolean().optional(),
  })
  .refine((body) => Object.keys(body).length > 0, { error: "Nothing to change" });

export const forecastEventListQuerySchema = listQuerySchema({
  sort: ["startsOn", "name"],
  defaultSort: "-startsOn",
  filters: {
    kind: z.enum(FORECAST_EVENT_KINDS).optional(),
    from: businessDateSchema.optional(),
    to: businessDateSchema.optional(),
    active: z.stringbool().optional(),
  },
});

export interface ForecastEventDto extends ForecastEventRule {
  readonly id: string;
  readonly name: string;
  readonly kind: ForecastEventKind;
  /** Set for events added from the standard calendar. */
  readonly standardKey: StandardForecastEventKey | null;
  /** The next occurrence from today (computed or confirmed), if any within a year. */
  readonly next: EventOccurrence | null;
  /** Dates confirmed per cycle (moon sighting, this year's Puja). */
  readonly confirmedDates: readonly (ConfirmedDates & { readonly note: string | null })[];
  readonly branches: readonly { readonly id: string; readonly name: string }[] | null;
  readonly categories: readonly { readonly id: string; readonly name: string }[] | null;
  readonly note: string | null;
  readonly isActive: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export const forecastListQuerySchema = listQuerySchema({
  sort: ["name", "forecast", "accuracy"],
  defaultSort: "-forecast",
  filters: {
    branchId: idSchema,
    categoryId: idSchema.optional(),
    /** Days from today the totals cover (1–90). */
    days: z.coerce.number().int().min(1).max(90).default(7),
  },
});

export const forecastDetailQuerySchema = z.strictObject({
  branchId: idSchema,
  /** Past days shown next to their forecast (7–120). */
  historyDays: z.coerce.number().int().min(7).max(120).default(28),
});

export const forecastRunBodySchema = z.strictObject({
  /** Null: every active branch. */
  branchId: idSchema.nullable().default(null),
});

export interface ForecastAccuracyDto {
  /** Σ|forecast − actual| ÷ Σ actual over the last 28 days, in basis points (null: no sales). */
  readonly wapeBp: number | null;
  /** Σ(forecast − actual) ÷ Σ actual: positive = forecast too high. */
  readonly biasBp: number | null;
  readonly days: number;
}

export interface ForecastRowDto {
  readonly variant: { readonly id: string; readonly sku: string; readonly name: string };
  readonly category: { readonly id: string; readonly name: string };
  readonly branchId: string;
  /** Forecast for the requested days from today. */
  readonly forecastMilli: number;
  readonly baseDailyMilli: number;
  readonly onHandMilli: number;
  /** Days today's stock lasts at the forecast (null: no demand forecast). */
  readonly coverDays: number | null;
  readonly accuracy: ForecastAccuracyDto;
  readonly generatedAt: string;
}

export interface ForecastDayDto {
  readonly date: string;
  readonly qtyMilli: number;
  readonly weekdayIndexBp: number;
  readonly eventUpliftBp: number;
  readonly promotionUpliftBp: number;
  readonly eventNames: readonly string[];
  readonly onPromotion: boolean;
}

export interface ForecastDetailDto {
  readonly variant: { readonly id: string; readonly sku: string; readonly name: string };
  readonly branchId: string;
  readonly model: string;
  readonly baseDailyMilli: number;
  readonly generatedAt: string | null;
  readonly days: readonly ForecastDayDto[];
  /** Past days: what sold and what had been forecast for the day. */
  readonly history: readonly {
    readonly date: string;
    readonly actualMilli: number;
    readonly forecastMilli: number | null;
  }[];
  readonly accuracy: ForecastAccuracyDto;
}

export interface ForecastRunResultDto {
  readonly branches: number;
  readonly variants: number;
  readonly rows: number;
}
export type AssortmentAction = (typeof ASSORTMENT_ACTIONS)[number];

export const assortmentListQuerySchema = listQuerySchema({
  sort: ["sales", "name", "cv", "margin"],
  defaultSort: "-sales",
  filters: {
    branchId: idSchema,
    abc: z.enum(ABC_CLASSES).optional(),
    xyz: z.enum(XYZ_CLASSES).optional(),
    action: z.enum(ASSORTMENT_ACTIONS).optional(),
    categoryId: idSchema.optional(),
  },
});

export interface VariantClassDto {
  readonly variant: { readonly id: string; readonly sku: string; readonly name: string };
  readonly category: { readonly id: string; readonly name: string };
  readonly branchId: string;
  readonly abc: AbcClass;
  readonly xyz: XyzClass;
  /** Net sales over the window (VAT included). */
  readonly salesPaisa: number;
  readonly qtyMilli: number;
  /** Null without `report.profit`. */
  readonly marginBp: number | null;
  /** Weekly demand variability: standard deviation ÷ mean. */
  readonly cvBp: number | null;
  readonly stockoutDays: number;
  readonly lastSoldOn: string | null;
  readonly onHandMilli: number;
  readonly action: AssortmentAction;
  readonly reason: string;
  readonly computedAt: string;
}

export const affinityListQuerySchema = listQuerySchema({
  sort: ["lift", "pairs", "confidence"],
  defaultSort: "-lift",
  filters: {
    productId: idSchema.optional(),
    /** Only pairs bought together at least this much more than by chance (10 000 = chance). */
    minLiftBp: z.coerce.number().int().min(0).max(1_000_000).optional(),
    minPairs: z.coerce.number().int().min(1).max(100_000).optional(),
  },
});

export interface AffinityPairDto {
  readonly product: { readonly id: string; readonly name: string };
  readonly related: { readonly id: string; readonly name: string };
  readonly pairCount: number;
  readonly confidenceBp: number;
  readonly liftBp: number;
  readonly computedAt: string;
}

/** `inventory.forecasting` (BIZ-03). */
export const forecastingConfigSchema = z.strictObject({
  lookbackWeeks: z.int().min(2).max(52),
  horizonDays: z.int().min(7).max(90),
  /** Lift assumed on promotion days for products with too little promotion history. */
  promotionUpliftBp: z.int().min(0).max(50_000),
  /** Reorder and replenishment suggestions use the forecast when there is one. */
  feedReorder: z.boolean(),
  /**
   * BIZ-11 (D-214): days added to the tabular Hijri date before the moon sighting is confirmed
   * (Bangladesh often starts a month a day after the computed date).
   */
  hijriAdjustDays: z.int().min(-2).max(2).default(0),
  /** BIZ-12: a day above this many times the median selling day is a one-off spike (2–10). */
  spikeFactor: z.int().min(2).max(10).default(3),
});
export type ForecastingConfig = z.infer<typeof forecastingConfigSchema>;

/** `inventory.assortmentRules` (BIZ-04). */
export const assortmentRulesSchema = z
  .strictObject({
    windowWeeks: z.int().min(4).max(52),
    aShareBp: z.int().min(1000).max(9900),
    bShareBp: z.int().min(1000).max(9999),
    xCvBp: z.int().min(500).max(20_000),
    yCvBp: z.int().min(1000).max(50_000),
  })
  .refine((rules) => rules.bShareBp > rules.aShareBp, {
    error: "The B share must be above the A share",
    path: ["bShareBp"],
  })
  .refine((rules) => rules.yCvBp > rules.xCvBp, {
    error: "The Y limit must be above the X limit",
    path: ["yCvBp"],
  });
export type AssortmentRules = z.infer<typeof assortmentRulesSchema>;

// Loss prevention, like-for-like, customer analytics, KPI targets (BIZ-06, 07, 09, 10; D-176) ----

const periodQueryShape = {
  from: businessDateSchema,
  to: businessDateSchema,
  branchId: idSchema.optional(),
};

function orderedPeriod(query: { from: string; to: string }, context: z.core.$RefinementCtx): void {
  if (query.to < query.from) {
    context.addIssue({ code: "custom", path: ["to"], message: "The period ends before it starts" });
  } else if (businessDaysBetween(query.from, query.to) >= ANALYTICS_MAX_DAYS) {
    context.addIssue({ code: "custom", path: ["from"], message: "Choose at most two years" });
  }
}
export type LossSubject = (typeof LOSS_SUBJECTS)[number];
export type LossIndicator = (typeof LOSS_INDICATORS)[number];

export const lossPreventionQuerySchema = z
  .strictObject({ ...periodQueryShape, by: z.enum(LOSS_SUBJECTS).default("cashier") })
  .superRefine(orderedPeriod);

export interface LossPreventionRowDto {
  readonly subject: { readonly id: string; readonly name: string };
  readonly bills: number;
  readonly salesPaisa: number;
  /** A count for bill-based indicators, paisa for sales-based ones. */
  readonly values: Readonly<Record<LossIndicator, number>>;
  /** Each indicator's rate in basis points of its base (bills or sales); null without a base. */
  readonly ratesBp: Readonly<Record<LossIndicator, number | null>>;
  /** Rate over the rate of everyone in view: 10 000 = typical, 20 000 = twice. Null when nobody had any. */
  readonly ratiosBp: Readonly<Record<LossIndicator, number | null>>;
  /** 0–100 (each ratio capped at 5×): 20 is typical, higher needs a look. */
  readonly score: number;
  readonly flags: readonly { readonly indicator: LossIndicator; readonly message: string }[];
  /** Fewer than 20 bills: the rates swing on single events. */
  readonly lowVolume: boolean;
}

export interface LossPreventionDto {
  readonly by: LossSubject;
  readonly from: string;
  readonly to: string;
  readonly overallRatesBp: Readonly<Record<LossIndicator, number | null>>;
  readonly rows: readonly LossPreventionRowDto[];
}
export type CompareWith = (typeof COMPARE_WITH)[number];

export const likeForLikeQuerySchema = z
  .strictObject({
    from: businessDateSchema,
    to: businessDateSchema,
    compare: z.enum(COMPARE_WITH).default("previous_year"),
  })
  .superRefine(orderedPeriod);

export interface LikeForLikeRowDto {
  readonly branch: { readonly id: string; readonly name: string };
  /** Net of returns, VAT included. */
  readonly salesPaisa: number;
  readonly priorSalesPaisa: number;
  readonly bills: number;
  readonly priorBills: number;
  readonly changeBp: number | null;
  /** Traded on every day of both periods' span: counted in the like-for-like total. */
  readonly comparable: boolean;
}

export interface LikeForLikeDto {
  readonly from: string;
  readonly to: string;
  readonly priorFrom: string;
  readonly priorTo: string;
  readonly rows: readonly LikeForLikeRowDto[];
  readonly comparable: {
    readonly salesPaisa: number;
    readonly priorSalesPaisa: number;
    readonly changeBp: number | null;
  };
}

export const categoryContributionQuerySchema = z
  .strictObject({
    ...periodQueryShape,
    level: z.enum(["department", "category"]).default("department"),
  })
  .superRefine(orderedPeriod);

export interface CategoryContributionRowDto {
  readonly category: { readonly id: string; readonly name: string };
  readonly salesPaisa: number;
  readonly qtyMilli: number;
  readonly shareBp: number | null;
  /** Null without `report.profit`. */
  readonly marginPaisa: number | null;
  readonly marginShareBp: number | null;
  readonly marginBp: number | null;
}

export const priceElasticityQuerySchema = z.strictObject({
  branchId: idSchema.optional(),
  /** Price changes applied within this many days (14–365). */
  days: z.coerce.number().int().min(14).max(365).default(90),
});
export type ElasticityHint = (typeof ELASTICITY_HINTS)[number];

export interface PriceElasticityRowDto {
  readonly variant: { readonly id: string; readonly sku: string; readonly name: string };
  readonly changedOn: string;
  readonly oldPricePaisa: number;
  readonly newPricePaisa: number;
  /** Average sold per day in equal windows before and after (up to 28 days each). */
  readonly dailyBeforeMilli: number;
  readonly dailyAfterMilli: number;
  readonly days: number;
  /** % change in quantity over % change in price, × 100 (−150 = −1.5). Null when not measurable. */
  readonly elasticityCenti: number | null;
  readonly hint: ElasticityHint;
}

/** BIZ-09 */
export const cohortQuerySchema = z.strictObject({
  /** Cohorts of the last this many months (by first purchase), 3–24. */
  months: z.coerce.number().int().min(3).max(24).default(12),
  branchId: idSchema.optional(),
});

export interface CohortRowDto {
  /** First purchase month, `2026-07`. */
  readonly cohort: string;
  readonly customers: number;
  /** Per month since the first (0 = that month): customers who bought, and what they spent. */
  readonly months: readonly {
    readonly offset: number;
    readonly active: number;
    readonly retentionBp: number;
    readonly salesPaisa: number;
  }[];
  /** Average spend per customer of the cohort so far. */
  readonly lifetimeValuePaisa: number;
}
export type ChurnRisk = (typeof CHURN_RISKS)[number];

export const churnListQuerySchema = listQuerySchema({
  sort: ["risk", "value", "lastPurchase"],
  defaultSort: "-value",
  filters: {
    risk: z.enum(CHURN_RISKS).optional(),
    branchId: idSchema.optional(),
  },
});

export interface ChurnRowDto {
  readonly customer: { readonly id: string; readonly name: string; readonly phone: string | null };
  readonly purchases: number;
  readonly firstPurchaseOn: string;
  readonly lastPurchaseOn: string;
  readonly daysSinceLast: number;
  /** Average days between purchases (null with one purchase). */
  readonly usualGapDays: number | null;
  readonly lifetimeValuePaisa: number;
  readonly last12MonthsPaisa: number;
  readonly risk: ChurnRisk;
}
export type KpiKey = (typeof KPI_KEYS)[number];
export type KpiStatus = (typeof KPI_STATUSES)[number];

export const kpiTargetBodySchema = z
  .strictObject({
    id: idSchema,
    subject: z.enum(KPI_SUBJECTS),
    /** Null for the business; else the branch, category or staff member. */
    subjectId: idSchema.nullable().default(null),
    /** Category, staff and supplier targets: count this branch only (null: every branch). */
    branchId: idSchema.nullable().default(null),
    kpi: z.enum(KPI_KEYS),
    period: z.enum(KPI_PERIODS),
    /** Any day of the period; stored as the period's first day. */
    periodOf: businessDateSchema,
    target: z.int().min(0).max(Number.MAX_SAFE_INTEGER),
    /** Alert when the pace falls below this share of the target (default 90 %). */
    alertBelowBp: z.int().min(1000).max(10_000).default(9000),
    isActive: z.boolean().default(true),
  })
  .superRefine((body, context) => {
    if (!KPI_SUBJECT_KEYS[body.subject].includes(body.kpi)) {
      context.addIssue({
        code: "custom",
        path: ["kpi"],
        message: `${KPI_KEY_LABELS[body.kpi]} cannot be set for this subject`,
      });
    }
    if ((body.subject === "business") !== (body.subjectId === null)) {
      context.addIssue({
        code: "custom",
        path: ["subjectId"],
        message: body.subject === "business" ? "Leave empty for the business" : "Required",
      });
    }
    if (body.branchId !== null && !KPI_BRANCH_SUBJECTS.includes(body.subject)) {
      context.addIssue({
        code: "custom",
        path: ["branchId"],
        message: "Only category, staff and supplier targets are set per branch",
      });
    }
  });

export const updateKpiTargetBodySchema = z
  .strictObject({
    target: z.int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
    alertBelowBp: z.int().min(1000).max(10_000).optional(),
    isActive: z.boolean().optional(),
  })
  .refine((body) => Object.keys(body).length > 0, { error: "Nothing to change" });

export const kpiProgressQuerySchema = listQuerySchema({
  sort: ["status", "progress"],
  defaultSort: "status",
  filters: {
    /** Targets whose period contains this day (default today). */
    date: businessDateSchema.optional(),
    subject: z.enum(KPI_SUBJECTS).optional(),
    branchId: idSchema.optional(),
    status: z.enum(KPI_STATUSES).optional(),
  },
});

export interface KpiProgressDto {
  readonly id: string;
  readonly subject: KpiSubject;
  readonly subjectRef: { readonly id: string; readonly name: string } | null;
  readonly branch: { readonly id: string; readonly name: string } | null;
  readonly kpi: KpiKey;
  readonly kind: ReportColumnKind;
  readonly period: KpiPeriod;
  readonly startsOn: string;
  readonly endsOn: string;
  readonly target: number;
  readonly actual: number;
  /** Actual over target. */
  readonly progressBp: number | null;
  /** Cumulative KPIs: actual over the share of the target due by today. */
  readonly paceBp: number | null;
  readonly alertBelowBp: number;
  readonly status: KpiStatus;
  readonly isActive: boolean;
}

/** MKT-11: a customer's buying pattern for the customer 360 view. */
export interface CustomerInsightsDto {
  readonly customerId: string;
  readonly visits: { readonly days30: number; readonly days90: number; readonly days365: number };
  readonly lastVisitOn: string | null;
  readonly averageBasketPaisa: number | null;
  readonly averageItemsMilli: number | null;
  readonly last12MonthsPaisa: number;
  readonly lifetimeValuePaisa: number;
  readonly topCategories: readonly {
    readonly id: string;
    readonly name: string;
    readonly salesPaisa: number;
  }[];
  readonly topProducts: readonly {
    readonly id: string;
    readonly sku: string;
    readonly name: string;
    readonly qtyMilli: number;
    readonly salesPaisa: number;
  }[];
  readonly channels: readonly {
    readonly channel: SaleChannel;
    readonly bills: number;
    readonly salesPaisa: number;
  }[];
  readonly preferredBranch: { readonly id: string; readonly name: string } | null;
  readonly churnRisk: ChurnRisk | null;
}

// Scorecards: supplier, warehouse, staff (SRM-06, WMS-12, HRM-12; task 7.14, D-177) -------------

/** SRM-06: how much each measure weighs in a supplier's overall score (they add up to 100 %). */
export const supplierScoreWeightsSchema = z
  .strictObject({
    onTimeBp: z.int().min(0).max(10_000),
    fillRateBp: z.int().min(0).max(10_000),
    qualityBp: z.int().min(0).max(10_000),
    priceBp: z.int().min(0).max(10_000),
    claimsBp: z.int().min(0).max(10_000),
  })
  .refine(
    (weights) =>
      weights.onTimeBp +
        weights.fillRateBp +
        weights.qualityBp +
        weights.priceBp +
        weights.claimsBp ===
      10_000,
    { error: "The weights must add up to 100 %" },
  );
export type SupplierScoreWeights = z.output<typeof supplierScoreWeightsSchema>;

export const supplierScorecardQuerySchema = listQuerySchema({
  sort: ["score", "name", "onTime", "fillRate", "purchases"],
  defaultSort: "-purchases",
  filters: {
    from: businessDateSchema,
    to: businessDateSchema,
    branchId: idSchema.optional(),
    supplierId: idSchema.optional(),
  },
}).superRefine(orderedPeriod);

export interface SupplierScorecardRowDto {
  readonly supplier: { readonly id: string; readonly name: string };
  /** Orders whose expected date fell in the period (and has passed). */
  readonly ordersDue: number;
  readonly ordersOnTime: number;
  /** Received in full by the expected date, over orders due. */
  readonly onTimeBp: number | null;
  readonly orderedMilli: number;
  readonly receivedMilli: number;
  /** Received (up to the ordered quantity) over ordered, on orders due. */
  readonly fillRateBp: number | null;
  /** Posted receipts in the period, with VAT. */
  readonly purchasesPaisa: number;
  /** Returned to the supplier as damaged, expired, wrong or poor quality. */
  readonly rejectedPaisa: number;
  readonly rejectBp: number | null;
  readonly receiptLines: number;
  /** Lines whose cost differed from the last receipt of the same product from this supplier. */
  readonly priceChangedLines: number;
  readonly priceStabilityBp: number | null;
  /** Average cost change against the last receipt (signed, weighted by value). */
  readonly avgCostChangeBp: number | null;
  readonly claims: number;
  readonly claimPaisa: number;
  readonly claimBp: number | null;
  /** 0–100 from the weighted measures it has; null with nothing to measure. */
  readonly score: number | null;
}

export const warehouseScorecardQuerySchema = z
  .strictObject({ ...periodQueryShape })
  .superRefine(orderedPeriod);

export interface WarehouseScorecardRowDto {
  readonly branch: { readonly id: string; readonly name: string };
  readonly pickLists: number;
  readonly pickLines: number;
  /** Lines picked exactly as listed. */
  readonly exactLines: number;
  readonly pickAccuracyBp: number | null;
  readonly orderedMilli: number;
  readonly pickedMilli: number;
  readonly fillRateBp: number | null;
  readonly putaways: number;
  /** Average minutes from a receipt being posted to its goods being put away. */
  readonly dockToStockMinutes: number | null;
  /** Now: stock in bins with a capacity over that capacity. */
  readonly capacityMilli: number;
  readonly usedMilli: number;
  readonly spaceUtilisationBp: number | null;
}

export const staffPerformanceQuerySchema = listQuerySchema({
  sort: ["name", "sales", "salesPerHour", "itemsPerMinute", "voidRate"],
  defaultSort: "-sales",
  filters: {
    from: businessDateSchema,
    to: businessDateSchema,
    branchId: idSchema.optional(),
    userId: idSchema.optional(),
  },
}).superRefine(orderedPeriod);

export interface StaffPerformanceRowDto {
  readonly user: { readonly id: string; readonly name: string };
  readonly employee: { readonly id: string; readonly code: string } | null;
  readonly shifts: number;
  readonly minutesOnShift: number;
  readonly bills: number;
  /** Net of returns they handled, VAT left out. */
  readonly salesPaisa: number;
  readonly itemsMilli: number;
  readonly salesPerHourPaisa: number | null;
  readonly itemsPerMinuteMilli: number | null;
  readonly voids: number;
  readonly voidRateBp: number | null;
  /** Days by attendance status (HR attendance of the linked employee). */
  readonly attendance: {
    readonly present: number;
    readonly late: number;
    readonly absent: number;
    readonly onLeave: number;
  };
  /** Present or late over days expected (present, late, absent). */
  readonly attendanceBp: number | null;
}
export type CommissionMethod = (typeof COMMISSION_METHODS)[number];

const MAX_COMMISSION_TIERS = 10;
const MILLI_PER_UNIT = 1000;
const BP_WHOLE = 10_000;

/**
 * A scheme's rule. `from` and `minimum` are paisa for net sales and gross margin, milli-units for
 * quantity; `rate` is basis points of the amount for net sales and gross margin, paisa per unit
 * for quantity.
 */
export const commissionRuleSchema = z
  .strictObject({
    basis: z.enum(COMMISSION_BASES),
    method: z.enum(COMMISSION_METHODS).default("whole"),
    tiers: z
      .array(
        z.strictObject({
          from: z.int().min(0).max(Number.MAX_SAFE_INTEGER),
          rate: z.int().min(0).max(1_000_000),
        }),
      )
      .min(1)
      .max(MAX_COMMISSION_TIERS),
    /** Nothing is paid below this. */
    minimum: z.int().min(0).max(Number.MAX_SAFE_INTEGER).default(0),
    /** The most one person earns from the scheme in a month (null: no cap). */
    capPaisa: z.int().min(0).max(Number.MAX_SAFE_INTEGER).nullable().default(null),
    /** Null: every branch / product / employee. */
    branchIds: z.array(idSchema).min(1).max(100).nullable().default(null),
    categoryIds: z.array(idSchema).min(1).max(100).nullable().default(null),
    employeeIds: z.array(idSchema).min(1).max(500).nullable().default(null),
  })
  .superRefine((rule, context) => {
    if (rule.tiers[0]?.from !== 0) {
      context.addIssue({
        code: "custom",
        path: ["tiers", 0, "from"],
        message: "The first tier starts at 0",
      });
    }
    rule.tiers.slice(1).forEach((tier, index) => {
      if (tier.from <= (rule.tiers[index]?.from ?? 0)) {
        context.addIssue({
          code: "custom",
          path: ["tiers", index + 1, "from"],
          message: "Each tier starts above the one before",
        });
      }
    });
    if (rule.basis !== "quantity" && rule.tiers.some((tier) => tier.rate > BP_WHOLE)) {
      context.addIssue({ code: "custom", path: ["tiers"], message: "A rate is at most 100 %" });
    }
  });
export type CommissionRule = z.output<typeof commissionRuleSchema>;

export const commissionSchemeBodySchema = z
  .strictObject({
    id: idSchema,
    name: textSchema(120),
    rule: commissionRuleSchema,
    validFrom: businessDateSchema,
    validTo: businessDateSchema.nullable().default(null),
    isActive: z.boolean().default(true),
  })
  .refine((body) => body.validTo === null || body.validTo >= body.validFrom, {
    path: ["validTo"],
    error: "The scheme ends before it starts",
  });

export const updateCommissionSchemeBodySchema = z
  .strictObject({
    name: textSchema(120).optional(),
    rule: commissionRuleSchema.optional(),
    validTo: businessDateSchema.nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .refine((body) => Object.keys(body).length > 0, { error: "Nothing to change" });

export const commissionSchemeListQuerySchema = listQuerySchema({
  sort: ["name", "validFrom"],
  defaultSort: "name",
  filters: { active: z.enum(["active", "inactive", "all"]).default("active") },
});

export interface CommissionSchemeDto {
  readonly id: string;
  readonly name: string;
  readonly rule: CommissionRule;
  readonly validFrom: string;
  readonly validTo: string | null;
  readonly isActive: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export const commissionCalculateBodySchema = z.strictObject({
  period: yearMonthSchema,
  /** One scheme, or every scheme valid in the period. */
  schemeId: idSchema.nullable().default(null),
});

export const commissionEarningListQuerySchema = listQuerySchema({
  sort: ["amount", "employee"],
  defaultSort: "-amount",
  filters: {
    period: yearMonthSchema.optional(),
    schemeId: idSchema.optional(),
    employeeId: idSchema.optional(),
    branchId: idSchema.optional(),
  },
});

export interface CommissionEarningDto {
  readonly id: string;
  readonly scheme: { readonly id: string; readonly name: string };
  readonly employee: { readonly id: string; readonly code: string; readonly name: string };
  readonly branchId: string;
  readonly period: string;
  readonly basis: CommissionBasis;
  /** What the rule measured: paisa, or milli-units for quantity. */
  readonly basisAmount: number;
  readonly amountPaisa: number;
  /** Set once the payroll run that paid it is approved; it cannot be recalculated then. */
  readonly payslipId: string | null;
  readonly calculatedAt: string;
}

export interface CommissionCalculateResultDto {
  readonly period: string;
  readonly schemes: number;
  readonly earnings: number;
  readonly totalPaisa: number;
}

/** HRM-09: what a scheme pays on an amount, integer paisa. */
export function commissionFor(rule: CommissionRule, amount: number): number {
  if (amount <= 0 || amount < rule.minimum) return 0;
  const unitScale = rule.basis === "quantity" ? MILLI_PER_UNIT : BP_WHOLE;
  const pay = (slice: number, rate: number) =>
    Number(divRoundHalfUp(BigInt(slice) * BigInt(rate), BigInt(unitScale)));
  const reached = rule.tiers.filter((tier) => tier.from <= amount);
  const earned =
    rule.method === "whole"
      ? pay(amount, reached.at(-1)?.rate ?? 0)
      : reached.reduce((sum, tier, index) => {
          const end = Math.min(amount, rule.tiers[index + 1]?.from ?? amount);
          return sum + pay(end - tier.from, tier.rate);
        }, 0);
  return rule.capPaisa === null ? earned : Math.min(earned, rule.capPaisa);
}

export const promotionEffectivenessQuerySchema = z
  .strictObject({ ...periodQueryShape, promotionId: idSchema.optional() })
  .superRefine(orderedPeriod);

export interface PromotionEffectivenessRowDto {
  readonly promotion: { readonly id: string; readonly name: string; readonly type: PromotionType };
  /** The part of the period the promotion ran (up to today). */
  readonly from: string;
  readonly to: string;
  readonly days: number;
  readonly bills: number;
  readonly customers: number;
  readonly discountPaisa: number;
  /** Paid back by a supplier or brand. */
  readonly fundedPaisa: number;
  /** What the promotion cost the shop: discount less funding. */
  readonly costPaisa: number;
  /** Lines the promotion priced: kept quantity and net (VAT left out, returns netted). */
  readonly qtyMilli: number;
  readonly salesPaisa: number;
  /** Null without `report.profit`. */
  readonly marginPaisa: number | null;
  /** All sales of the promoted products per day: before it started and while it ran. */
  readonly baselineDailyMilli: number;
  readonly dailyMilli: number;
  readonly upliftBp: number | null;
  /** Margin of the promoted products while it ran less their normal margin over as many days. */
  readonly incrementalMarginPaisa: number | null;
  readonly couponsIssued: number;
  readonly couponsRedeemed: number;
  readonly redemptionBp: number | null;
}

export const campaignEffectivenessQuerySchema = z
  .strictObject({
    from: businessDateSchema,
    to: businessDateSchema,
    /** A recipient who buys within this many days of the message counts as a response. */
    windowDays: z.coerce.number().int().min(1).max(60).default(14),
  })
  .superRefine(orderedPeriod);

export interface CampaignEffectivenessRowDto {
  readonly campaign: { readonly id: string; readonly name: string };
  readonly channel: MessageChannel;
  readonly launchedAt: string | null;
  readonly sent: number;
  readonly failed: number;
  readonly costPaisa: number;
  readonly couponsIssued: number;
  readonly couponsRedeemed: number;
  readonly redemptionBp: number | null;
  /** Recipients who bought within the window after their message. */
  readonly responders: number;
  readonly responseBp: number | null;
  /** What responders spent in their window (VAT included, returns netted). */
  readonly revenuePaisa: number;
  /** Discounts given on the campaign's coupons. */
  readonly discountPaisa: number;
  /** Revenue per taka of message cost and coupon discount, basis points (null when nothing spent). */
  readonly revenuePerCostBp: number | null;
}
