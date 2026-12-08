/**
 * Consumer-rights cases (task 7.E18, SVC-07, D-219): the log of complaints made against the
 * business to the Directorate of National Consumer Rights Protection (DNCRP) or another
 * authority — the notice, the reply, hearings, the decision with any fine and the complainant's
 * share, and payment. Each step is kept as an append-only event; the case links to the ticket,
 * receipt and customer it is about.
 */
import { z } from "zod";
import {
  businessDateSchema,
  idSchema,
  ifUnmodifiedSinceSchema,
  listQuerySchema,
  nonNegativePaisaSchema,
  nullableTextSchema,
  textSchema,
} from "./common";

export const CONSUMER_CASE_AUTHORITIES = [
  "dncrp",
  "mobile_court",
  "consumer_court",
  "other",
] as const;
export type ConsumerCaseAuthority = (typeof CONSUMER_CASE_AUTHORITIES)[number];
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
export type ConsumerCaseStatus = (typeof CONSUMER_CASE_STATUSES)[number];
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
export type ConsumerCaseOutcome = (typeof CONSUMER_CASE_OUTCOMES)[number];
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
export type ConsumerCaseEventKind = (typeof CONSUMER_CASE_EVENT_KINDS)[number];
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

const MAX_FILES = 10;
const MAX_SECTIONS = 20;
const MAX_SECTION_LENGTH = 20;
const MAX_REFERENCE_LENGTH = 80;
const MAX_NAME_LENGTH = 120;
const MIN_PHONE_LENGTH = 6;
const MAX_PHONE_LENGTH = 20;
const MAX_ALLEGATION_LENGTH = 4000;
const MAX_NOTE_LENGTH = 2000;
const MAX_PAYMENT_NOTE_LENGTH = 1000;
const phoneSchema = z.string().trim().min(MIN_PHONE_LENGTH).max(MAX_PHONE_LENGTH);
const fileIdsSchema = z.array(idSchema).max(MAX_FILES).default([]);
/** A section of the Consumer Rights Protection Act 2009 cited, e.g. "45" or "44(1)". */
const sectionSchema = z.string().trim().min(1).max(MAX_SECTION_LENGTH);

export const createConsumerCaseBodySchema = z
  .strictObject({
    id: idSchema,
    branchId: idSchema,
    authority: z.enum(CONSUMER_CASE_AUTHORITIES).default("dncrp"),
    /** The authority's case or notice number. */
    referenceNo: textSchema(MAX_REFERENCE_LENGTH),
    receivedOn: businessDateSchema,
    /** The date the notice asks for a reply by. */
    respondBy: businessDateSchema.nullable().default(null),
    complainantName: textSchema(MAX_NAME_LENGTH),
    complainantPhone: phoneSchema.nullable().default(null),
    customerId: idSchema.nullable().default(null),
    ticketId: idSchema.nullable().default(null),
    saleId: idSchema.nullable().default(null),
    allegation: textSchema(MAX_ALLEGATION_LENGTH),
    sections: z.array(sectionSchema).max(MAX_SECTIONS).default([]),
    assignedTo: idSchema.nullable().default(null),
    fileIds: fileIdsSchema,
  })
  .refine((body) => body.respondBy === null || body.respondBy >= body.receivedOn, {
    error: "The reply date cannot be before the notice",
    path: ["respondBy"],
  });
export type CreateConsumerCaseBody = z.output<typeof createConsumerCaseBodySchema>;

export const updateConsumerCaseBodySchema = z
  .strictObject({
    respondBy: businessDateSchema.nullable().optional(),
    complainantPhone: phoneSchema.nullable().optional(),
    customerId: idSchema.nullable().optional(),
    ticketId: idSchema.nullable().optional(),
    saleId: idSchema.nullable().optional(),
    allegation: textSchema(MAX_ALLEGATION_LENGTH).optional(),
    sections: z.array(sectionSchema).max(MAX_SECTIONS).optional(),
    assignedTo: idSchema.nullable().optional(),
    ifUnmodifiedSince: ifUnmodifiedSinceSchema,
  })
  .refine(
    (body) => Object.keys(body).some((key) => key !== "ifUnmodifiedSince"),
    "Change at least one field",
  );
export type UpdateConsumerCaseBody = z.output<typeof updateConsumerCaseBodySchema>;

export const consumerCaseEventBodySchema = z
  .strictObject({
    id: idSchema,
    kind: z.enum(MANUAL_CONSUMER_CASE_EVENTS),
    occurredOn: businessDateSchema,
    note: textSchema(MAX_NOTE_LENGTH),
    /** `hearing_scheduled`: the hearing date. */
    hearingOn: businessDateSchema.nullable().default(null),
    fileIds: fileIdsSchema,
  })
  .refine((body) => (body.kind === "hearing_scheduled") === (body.hearingOn !== null), {
    error: "A hearing needs its date (and only a hearing has one)",
    path: ["hearingOn"],
  });
export type ConsumerCaseEventBody = z.output<typeof consumerCaseEventBodySchema>;

export const consumerCaseDecisionBodySchema = z
  .strictObject({
    outcome: z.enum(CONSUMER_CASE_OUTCOMES),
    decidedOn: businessDateSchema,
    note: textSchema(MAX_NOTE_LENGTH),
    /** Fine imposed (penalised). */
    finePaisa: nonNegativePaisaSchema.nullable().default(null),
    /** The part of the fine the law gives the complainant (25 % under section 76(4)). */
    complainantSharePaisa: nonNegativePaisaSchema.nullable().default(null),
    /** Compensation agreed or ordered (settled or penalised). */
    compensationPaisa: nonNegativePaisaSchema.nullable().default(null),
    fileIds: fileIdsSchema,
  })
  .refine((body) => body.outcome !== "penalised" || (body.finePaisa ?? 0) > 0, {
    error: "Enter the fine",
    path: ["finePaisa"],
  })
  .refine(
    (body) =>
      body.complainantSharePaisa === null ||
      (body.finePaisa !== null && body.complainantSharePaisa <= body.finePaisa),
    { error: "The complainant's share is part of the fine", path: ["complainantSharePaisa"] },
  )
  .refine(
    (body) =>
      body.outcome === "penalised" ||
      (body.finePaisa === null && body.complainantSharePaisa === null),
    { error: "Only a fine decision has a fine", path: ["finePaisa"] },
  );
export type ConsumerCaseDecisionBody = z.output<typeof consumerCaseDecisionBodySchema>;

export const consumerCasePaymentBodySchema = z.strictObject({
  paidOn: businessDateSchema,
  /** Treasury challan, receipt or transfer reference. */
  reference: textSchema(MAX_NAME_LENGTH),
  /** The expense the payment was booked as (FIN), when it was. */
  expenseId: idSchema.nullable().default(null),
  note: nullableTextSchema(MAX_PAYMENT_NOTE_LENGTH).default(null),
  fileIds: fileIdsSchema,
});
export type ConsumerCasePaymentBody = z.output<typeof consumerCasePaymentBodySchema>;

export const consumerCaseListQuerySchema = listQuerySchema({
  sort: ["receivedOn", "respondBy", "nextHearingOn"],
  defaultSort: "-receivedOn",
  filters: {
    branchId: idSchema.optional(),
    authority: z.enum(CONSUMER_CASE_AUTHORITIES).optional(),
    status: z.enum(CONSUMER_CASE_STATUSES).optional(),
    /** Only cases still open. */
    open: z.enum(["true", "false"]).optional(),
  },
});

interface Named {
  readonly id: string;
  readonly name: string;
}

export interface ConsumerCaseEventDto {
  readonly id: string;
  readonly kind: ConsumerCaseEventKind;
  readonly occurredOn: string;
  readonly note: string | null;
  readonly hearingOn: string | null;
  readonly fileIds: readonly string[];
  readonly createdBy: Named;
  readonly createdAt: string;
}

export interface ConsumerCaseDto {
  readonly id: string;
  readonly branch: Named;
  readonly authority: ConsumerCaseAuthority;
  readonly referenceNo: string;
  readonly receivedOn: string;
  readonly respondBy: string | null;
  readonly complainantName: string;
  readonly complainantPhone: string | null;
  readonly customer: Named | null;
  readonly ticket: { readonly id: string; readonly number: string } | null;
  readonly sale: { readonly id: string; readonly number: string } | null;
  readonly allegation: string;
  readonly sections: readonly string[];
  readonly status: ConsumerCaseStatus;
  readonly nextHearingOn: string | null;
  readonly assignedTo: Named | null;
  /** The reply is due and not sent (`respondBy` passed while `received`). */
  readonly replyOverdue: boolean;
  readonly decidedOn: string | null;
  readonly decisionNote: string | null;
  readonly finePaisa: number | null;
  readonly complainantSharePaisa: number | null;
  readonly compensationPaisa: number | null;
  readonly paidOn: string | null;
  readonly paymentReference: string | null;
  readonly expenseId: string | null;
  readonly fileIds: readonly string[];
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ConsumerCaseDetailDto extends ConsumerCaseDto {
  readonly events: readonly ConsumerCaseEventDto[];
}
