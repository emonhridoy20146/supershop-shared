/**
 * Zod-free constants of `schemas/masked-calls.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/masked-calls.ts` re-exports them.
 */
import type { MaskedCallDirection, MaskedCallStatus } from "../schemas/masked-calls";

export const MASKED_CALL_DIRECTIONS = ["to_customer", "from_customer"] as const;

export const MASKED_CALL_DIRECTION_LABELS: Readonly<Record<MaskedCallDirection, string>> = {
  to_customer: "Called the customer",
  from_customer: "The customer called",
};

export const MASKED_CALL_STATUSES = [
  "requested",
  "ringing",
  "connected",
  "completed",
  "no_answer",
  "busy",
  "failed",
] as const;

export const MASKED_CALL_STATUS_LABELS: Readonly<Record<MaskedCallStatus, string>> = {
  requested: "Requested",
  ringing: "Ringing",
  connected: "Connected",
  completed: "Completed",
  no_answer: "No answer",
  busy: "Busy",
  failed: "Failed",
};

/** Statuses after which nothing more happens to a call. */
export const MASKED_CALL_FINAL_STATUSES: readonly MaskedCallStatus[] = [
  "completed",
  "no_answer",
  "busy",
  "failed",
];

/** Calls one person may start for one order in an hour. */
export const MASKED_CALLS_PER_HOUR = 6;
