/**
 * Zod-free constants of `schemas/consumer-cases.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/consumer-cases.ts` re-exports them.
 */
import type {
  ConsumerCaseAuthority,
  ConsumerCaseEventKind,
  ConsumerCaseStatus,
} from "../schemas/consumer-cases";

export const CONSUMER_CASE_AUTHORITIES = [
  "dncrp",
  "mobile_court",
  "consumer_court",
  "other",
] as const;

export const CONSUMER_CASE_AUTHORITY_LABELS: Readonly<Record<ConsumerCaseAuthority, string>> = {
  dncrp: "DNCRP (consumer rights directorate)",
  mobile_court: "Mobile court",
  consumer_court: "Court",
  other: "Other authority",
};

export const CONSUMER_CASE_STATUSES = [
  "received",
  "responded",
  "hearing",
  "settled",
  "penalised",
  "dismissed",
  "withdrawn",
] as const;

export const CONSUMER_CASE_STATUS_LABELS: Readonly<Record<ConsumerCaseStatus, string>> = {
  received: "Notice received",
  responded: "Reply sent",
  hearing: "Hearing set",
  settled: "Settled",
  penalised: "Fined",
  dismissed: "Dismissed",
  withdrawn: "Withdrawn",
};

/** Outcomes that close a case. */
export const CONSUMER_CASE_OUTCOMES = ["settled", "penalised", "dismissed", "withdrawn"] as const;

export const OPEN_CONSUMER_CASE_STATUSES = ["received", "responded", "hearing"] as const;

export const CONSUMER_CASE_EVENT_KINDS = [
  "received",
  "response_submitted",
  "hearing_scheduled",
  "hearing_held",
  "decision",
  "payment",
  "note",
] as const;

export const CONSUMER_CASE_EVENT_LABELS: Readonly<Record<ConsumerCaseEventKind, string>> = {
  received: "Notice received",
  response_submitted: "Reply sent",
  hearing_scheduled: "Hearing set",
  hearing_held: "Hearing held",
  decision: "Decision",
  payment: "Paid",
  note: "Note",
};

/** Events staff add by hand; decisions and payments have their own calls. */
export const MANUAL_CONSUMER_CASE_EVENTS = [
  "response_submitted",
  "hearing_scheduled",
  "hearing_held",
  "note",
] as const;
