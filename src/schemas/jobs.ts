import { z } from "zod";
import { businessDateSchema, idSchema, listQuerySchema } from "./common";
import { JOB_RUN_STATUSES, type JobRunStatus } from "./accounting";
import { JOB_NAMES } from "../constants/jobs";
export { JOB_NAMES, markdownPercentFor } from "../constants/jobs";
export type JobName = (typeof JOB_NAMES)[number];

export interface JobDefinitionDto {
  readonly name: JobName;
  readonly label: string;
  readonly description: string;
  /** Cron, Asia/Dhaka. */
  readonly schedule: string;
  readonly retryLimit: number;
  readonly lastRun: JobRunDto | null;
}

export interface JobRunDto {
  readonly id: string;
  readonly job: string;
  readonly status: JobRunStatus;
  readonly attempt: number;
  readonly startedAt: string;
  readonly finishedAt: string | null;
  /** What the run did (counts) or why it failed. */
  readonly detail: Readonly<Record<string, unknown>> | null;
  /**
   * OPS-02 (D-233): the id on every log line and error report of this run; for a manual run, the
   * id of the request that queued it. Null for runs before migration 0169.
   */
  readonly correlationId: string | null;
}

export const jobRunListQuerySchema = listQuerySchema({
  sort: ["startedAt"],
  defaultSort: "-startedAt",
  filters: {
    job: z.enum(JOB_NAMES).optional(),
    status: z.enum(JOB_RUN_STATUSES).optional(),
  },
});

export const jobNameParamSchema = z.strictObject({ name: z.enum(JOB_NAMES) });

export interface DeadLetterDto {
  readonly id: string;
  readonly job: string;
  readonly data: Readonly<Record<string, unknown>> | null;
  readonly failedAt: string | null;
  readonly createdAt: string;
  readonly error: string | null;
}

export const deadLetterParamSchema = z.strictObject({ id: z.uuid() });

export const runJobBodySchema = z.strictObject({
  /** Only for jobs that work one branch (alerts, signals); all branches when left out. */
  branchId: idSchema.optional(),
});

// ---------------------------------------------------------------------------------------------
// PUR-04, PRC-09, POS-21: suggestions and signals (also read by screens)

export const reorderSuggestionsQuerySchema = z.strictObject({
  branchId: idSchema.optional(),
  supplierId: idSchema.optional(),
});

export interface ReorderSuggestionDto {
  readonly variant: { readonly id: string; readonly sku: string; readonly name: string };
  readonly supplier: { readonly id: string; readonly code: string; readonly name: string } | null;
  readonly onHandMilli: number;
  /** Ordered on approved purchase orders and not yet received. */
  readonly onOrderMilli: number;
  /** Expected sales per day: the demand forecast over lead time + cover, else the history average. */
  readonly dailySalesMilli: number;
  /** Where the daily rate came from (BIZ-03, D-175). */
  readonly dailySource?: "forecast" | "history";
  readonly leadTimeDays: number;
  readonly minQtyMilli: number | null;
  readonly maxQtyMilli: number | null;
  /** What to order: up to the cover (lead time + cover days, or the maximum), in whole packs. */
  readonly suggestedQtyMilli: number;
  readonly packFactorMilli: number | null;
  readonly lastCostPaisa: number | null;
  readonly estimatedCostPaisa: number | null;
  readonly reason: "below_minimum" | "below_reorder_point" | "out_of_stock";
}

export const markdownSuggestionsQuerySchema = z.strictObject({
  branchId: idSchema.optional(),
});

export interface MarkdownSuggestionDto {
  readonly batch: {
    readonly id: string;
    readonly batchNo: string | null;
    readonly expiryDate: string;
  };
  readonly variant: { readonly id: string; readonly sku: string; readonly name: string };
  readonly branch: { readonly id: string; readonly code: string; readonly name: string };
  readonly daysLeft: number;
  readonly qtyMilli: number;
  readonly pricePaisa: number;
  readonly markdownPercent: number;
  readonly suggestedPricePaisa: number;
  readonly avgCostPaisa: number | null;
  /** The suggested price is under the average cost (a loss, but less than throwing it away). */
  readonly belowCost: boolean;
}

/** One click: the branch's price of the SKU becomes the marked-down price now (a price change). */
export const applyMarkdownBodySchema = z.strictObject({
  id: idSchema,
  variantId: idSchema,
  branchId: idSchema,
  pricePaisa: z.int().min(0),
  reason: z.string().trim().min(1).max(300).optional(),
});

export const posSignalsQuerySchema = z.strictObject({
  branchId: idSchema.optional(),
  date: businessDateSchema.optional(),
});

export interface PosSignalDto {
  readonly cashier: { readonly id: string; readonly name: string };
  readonly branch: { readonly id: string; readonly code: string; readonly name: string };
  readonly date: string;
  readonly voids: number;
  readonly lineRemoves: number;
  readonly drawerOpens: number;
  readonly discountApprovals: number;
  /** The counts above their branch's thresholds. */
  readonly flags: readonly ("voids" | "lineRemoves" | "drawerOpens" | "discountApprovals")[];
}
