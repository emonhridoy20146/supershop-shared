/**
 * ONL-28 (D-209): a rider's trip — several delivery orders taken out together, visited in an
 * optimised stop order (nearest next, then 2-opt; shared `optimiseStopOrder`). The dispatcher
 * plans the trip, then hands it over: every bag is scanned, so none is left behind, and all its
 * orders go out at once. The trip ends when its last order is delivered, returned or cancelled.
 */
import { z } from "zod";
import type { GeoPoint } from "../geo";
import { idSchema, listQuerySchema, textSchema } from "./common";
import type { OrderStatus } from "./orders";

export const RIDER_TRIP_STATUSES = ["planned", "out", "completed", "cancelled"] as const;
export type RiderTripStatus = (typeof RIDER_TRIP_STATUSES)[number];
export const RIDER_TRIP_STATUS_LABELS: Readonly<Record<RiderTripStatus, string>> = {
  planned: "Planned",
  out: "Out",
  completed: "Completed",
  cancelled: "Cancelled",
};

/** Hard ceiling; the branch's own limit is `online.tripMaxStops`. */
export const RIDER_TRIP_MAX_STOPS = 30;
const SCAN_MAX = 60;
const REASON_MAX = 300;

const uniqueIds = (ids: readonly string[]) => new Set(ids).size === ids.length;

export const createRiderTripBodySchema = z.strictObject({
  /** The trip's id: also the idempotency key. */
  id: idSchema,
  branchId: idSchema,
  riderId: idSchema,
  orderIds: z
    .array(idSchema)
    .min(1)
    .max(RIDER_TRIP_MAX_STOPS)
    .refine(uniqueIds, { error: "List each order once" }),
});
export type CreateRiderTripBody = z.input<typeof createRiderTripBodySchema>;

export const riderTripListQuerySchema = listQuerySchema({
  sort: ["createdAt"],
  defaultSort: "-createdAt",
  filters: {
    branchId: idSchema.optional(),
    riderId: idSchema.optional(),
    status: z.enum(RIDER_TRIP_STATUSES).optional(),
  },
});

export const handoverRiderTripBodySchema = z.strictObject({
  /** What was scanned from the bags: order numbers (or ids), each bag of the trip once. */
  scanned: z.array(z.string().trim().min(1).max(SCAN_MAX)).min(1).max(RIDER_TRIP_MAX_STOPS),
});

export const cancelRiderTripBodySchema = z.strictObject({ reason: textSchema(REASON_MAX) });

export const riderTripSuggestionQuerySchema = z.strictObject({ branchId: idSchema });

export interface RiderTripStopDto {
  readonly position: number;
  readonly order: {
    readonly id: string;
    readonly number: string;
    readonly status: OrderStatus;
    readonly contactName: string;
    readonly address: Readonly<Record<string, unknown>> | null;
    readonly bay: string | null;
    readonly codDuePaisa: number;
    readonly totalPaisa: number;
  };
  readonly location: GeoPoint | null;
  /** From the previous stop (the shop for the first), when both are pinned. */
  readonly legM: number | null;
}

export interface RiderTripDto {
  readonly id: string;
  readonly number: string;
  readonly branch: { readonly id: string; readonly code: string; readonly name: string };
  readonly rider: { readonly id: string; readonly name: string };
  readonly status: RiderTripStatus;
  readonly stops: readonly RiderTripStopDto[];
  /** Along the pinned stops in trip order (null: no stop pinned). */
  readonly totalM: number | null;
  readonly codDuePaisa: number;
  /** All stops in order in the phone's map app. */
  readonly navigationUrl: string | null;
  readonly createdAt: string;
  readonly createdBy: { readonly id: string; readonly name: string };
  readonly handedOverAt: string | null;
  readonly handedOverBy: { readonly id: string; readonly name: string } | null;
  readonly completedAt: string | null;
  readonly cancelledAt: string | null;
  readonly cancelReason: string | null;
}

/** Packed delivery orders not on a trip, grouped by zone and slot into trips of the stop limit. */
export interface RiderTripSuggestionDto {
  readonly maxStops: number;
  readonly batches: readonly {
    readonly zone: { readonly id: string; readonly name: string } | null;
    readonly slotDate: string | null;
    readonly orderIds: readonly string[];
    readonly totalM: number | null;
  }[];
}
