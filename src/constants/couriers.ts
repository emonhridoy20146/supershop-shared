/**
 * Zod-free constants of `schemas/couriers.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/couriers.ts` re-exports them.
 */
import type { CourierRemittanceStatus, RemittanceLineMatch } from "../schemas/couriers";
import type { CourierBookingStatus } from "../schemas/integrations";

export const COURIER_BOOKING_STATUS_LABELS: Readonly<Record<CourierBookingStatus, string>> = {
  requested: "Being booked",
  booked: "Booked, waiting for pickup",
  picked_up: "Picked up by the courier",
  in_transit: "On the way",
  delivered: "Delivered",
  returned: "Returned to us",
  cancelled: "Cancelled",
  failed: "Booking failed",
};

/** Statuses after which nothing more happens to a parcel. */
export const COURIER_FINAL_STATUSES: readonly CourierBookingStatus[] = [
  "delivered",
  "returned",
  "cancelled",
  "failed",
];

// COD remittance (INT-03) ------------------------------------------------------------------------

export const COURIER_REMITTANCE_STATUSES = ["draft", "posted", "cancelled"] as const;

export const COURIER_REMITTANCE_STATUS_LABELS: Readonly<Record<CourierRemittanceStatus, string>> = {
  draft: "Draft",
  posted: "Posted",
  cancelled: "Cancelled",
};

export const REMITTANCE_LINE_MATCHES = [
  "matched",
  "unmatched",
  "amount_mismatch",
  "not_delivered",
  "duplicate",
] as const;

export const REMITTANCE_LINE_MATCH_LABELS: Readonly<Record<RemittanceLineMatch, string>> = {
  matched: "Matched",
  unmatched: "Not one of our parcels",
  amount_mismatch: "Cash differs from the order",
  not_delivered: "Not delivered in our records",
  duplicate: "Already remitted",
};

// Maps (INT-11) ----------------------------------------------------------------------------------

export const MAP_PROVIDERS = ["google", "barikoi"] as const;
