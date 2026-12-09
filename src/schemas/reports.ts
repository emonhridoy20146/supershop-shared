import { z } from "zod";
import type { Permission } from "../permissions";
import { businessDateSchema, idSchema } from "./common";
import {
  type REPORTS,
  type REPORT_COLUMN_KINDS,
  type REPORT_FILTERS,
  type REPORT_GROUPS,
} from "../constants/reports";
export {
  REPORTS,
  REPORT_COLUMN_KINDS,
  REPORT_FILTERS,
  REPORT_GROUPS,
  REPORT_GROUP_LABELS,
  REPORT_GROUP_PERMISSIONS,
  REPORT_KEYS,
  REPORT_MAX_ROWS,
  reportDefinition,
} from "../constants/reports";
export type ReportGroup = (typeof REPORT_GROUPS)[number];
export type ReportFilter = (typeof REPORT_FILTERS)[number];

export interface ReportDefinition {
  readonly key: string;
  readonly group: ReportGroup;
  readonly title: string;
  readonly description: string;
  readonly filters: readonly ReportFilter[];
  /** When the report takes `groupBy`: the choices, the first is the default. */
  readonly groupBy?: readonly string[];
  /** When the report takes `days`: its default. */
  readonly defaultDays?: number;
  /** A permission of its own instead of its group's (FIN-06 consolidation). */
  readonly permission?: Permission;
}

export type ReportKey = (typeof REPORTS)[number]["key"];

/** One query shape for every report; each report reads the filters it takes. */
export const reportQuerySchema = z.strictObject({
  from: businessDateSchema.optional(),
  to: businessDateSchema.optional(),
  asOf: businessDateSchema.optional(),
  branchId: idSchema.optional(),
  groupBy: z.string().trim().min(1).max(30).optional(),
  categoryId: idSchema.optional(),
  supplierId: idSchema.optional(),
  variantId: idSchema.optional(),
  accountId: idSchema.optional(),
  cashAccountId: idSchema.optional(),
  cashierId: idSchema.optional(),
  days: z.coerce.number().int().min(1).max(3650).optional(),
});
export type ReportQuery = z.infer<typeof reportQuerySchema>;

export const reportExportQuerySchema = reportQuerySchema.extend({
  format: z.enum(["xlsx", "pdf"]),
});
export type ReportColumnKind = (typeof REPORT_COLUMN_KINDS)[number];

export interface ReportColumnDto {
  readonly key: string;
  readonly label: string;
  readonly kind: ReportColumnKind;
}

/** Money in paisa, quantities in milli-units, percentages in basis points. */
export type ReportCell = string | number | null;

export interface ReportRowDto {
  readonly cells: Readonly<Record<string, ReportCell>>;
  /** The record the first column drills down to. */
  readonly link?: { readonly type: string; readonly id: string } | null;
}

export interface ReportDto {
  readonly key: ReportKey;
  readonly title: string;
  /** The filters the report used, defaults filled in. */
  readonly filters: Readonly<Record<string, string | number | null>>;
  readonly columns: readonly ReportColumnDto[];
  readonly rows: readonly ReportRowDto[];
  /** Totals of the money and quantity columns (and others where a total means something). */
  readonly totals: Readonly<Record<string, ReportCell>> | null;
  /** Rows the report has in all; `truncated` when more than were returned. */
  readonly total: number;
  readonly truncated: boolean;
  readonly generatedAt: string;
}

export interface ReportCatalogItemDto extends ReportDefinition {
  readonly permission: Permission;
}

// ---------------------------------------------------------------------------------------------
// RPT-01: the owner's dashboard

export const dashboardQuerySchema = z.strictObject({
  /** The day shown; defaults to today. */
  date: businessDateSchema.optional(),
  branchId: idSchema.optional(),
});

/** One day's selling figures. `grossProfitPaisa` is null without `report.profit`. */
export interface DashboardDayDto {
  readonly date: string;
  readonly salesPaisa: number;
  readonly bills: number;
  readonly averageBasketPaisa: number;
  readonly returnsPaisa: number;
  readonly grossProfitPaisa: number | null;
}

export interface DashboardBranchDto {
  readonly branch: { readonly id: string; readonly code: string; readonly name: string };
  readonly today: DashboardDayDto;
  readonly yesterday: DashboardDayDto;
  readonly lastWeek: DashboardDayDto;
  readonly cashInHandPaisa: number;
  readonly openShifts: number;
}

export interface DashboardDto {
  readonly date: string;
  readonly branchId: string | null;
  readonly today: DashboardDayDto;
  readonly yesterday: DashboardDayDto;
  /** The same weekday a week before. */
  readonly lastWeek: DashboardDayDto;
  /** Tills and safes at the end of the day (from the journal). */
  readonly cashInHandPaisa: number;
  /** What credit customers owe now (open bills of the branches). */
  readonly receivablePaisa: number;
  /** What is owed to suppliers now (open bills), and advances paid to them. */
  readonly payablePaisa: number;
  readonly supplierAdvancesPaisa: number;
  readonly unverifiedMfs: { readonly count: number; readonly amountPaisa: number };
  readonly openShifts: number;
  /** Net sales by hour (0–23) of the day and of the day before. */
  readonly hourly: readonly {
    readonly hour: number;
    readonly todayPaisa: number;
    readonly yesterdayPaisa: number;
  }[];
  readonly topProducts: readonly {
    readonly variantId: string;
    readonly name: string;
    readonly qtyMilli: number;
    readonly salesPaisa: number;
  }[];
  readonly byBranch: readonly DashboardBranchDto[];
  readonly generatedAt: string;
}
