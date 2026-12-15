import { z } from "zod";

/**
 * The staff app's home (design pass S2, D-277): how much work waits in each handheld task, for
 * the person and the branch the handheld works in. Only tasks the person may do are counted.
 */
export const HANDHELD_COUNTED_TASKS = [
  "delivery",
  "field-sales",
  "putaway",
  "pick",
  "receive",
  "count",
] as const;
export type HandheldCountedTask = (typeof HANDHELD_COUNTED_TASKS)[number];

export interface HandheldSummaryDto {
  /** Waiting work per task: deliveries given to you, today's visits left, open put-aways … */
  readonly counts: Partial<Record<HandheldCountedTask, number>>;
}

/** `GET /handheld/summary` takes nothing; anything sent is refused (04 §3). */
export const handheldSummaryQuerySchema = z.strictObject({});

/** The tasks that can have a count: any one of them opens the summary. */
export const HANDHELD_SUMMARY_PERMISSIONS = [
  "order.deliver",
  "field_sales.access",
  "putaway.perform",
  "pick.perform",
  "shipment.receive",
  "stock.count",
] as const;
