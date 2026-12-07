/**
 * Analytics, forecasting and performance (BIZ-01…12, SRM-06, WMS-12, HRM-09, 12, phase 7): the
 * stored values of the saved-view, forecast, KPI and commission tables. Request and response
 * schemas are added by tasks 7.12–7.14. ABC classes are in `warehouse.ts` (`ABC_CLASSES`).
 * Stored values: add new ones, never rename one.
 */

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
