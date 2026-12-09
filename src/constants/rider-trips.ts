/**
 * Zod-free constants of `schemas/rider-trips.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/rider-trips.ts` re-exports them.
 */
import type { RiderTripStatus } from "../schemas/rider-trips";

export const RIDER_TRIP_STATUSES = ["planned", "out", "completed", "cancelled"] as const;

export const RIDER_TRIP_STATUS_LABELS: Readonly<Record<RiderTripStatus, string>> = {
  planned: "Planned",
  out: "Out",
  completed: "Completed",
  cancelled: "Cancelled",
};

/** Hard ceiling; the branch's own limit is `online.tripMaxStops`. */
export const RIDER_TRIP_MAX_STOPS = 30;
