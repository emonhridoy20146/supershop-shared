/**
 * Privacy governance (CUS-11, CUS-14; task 8.E1, D-243): the register of processing activities,
 * kept as versions for at least five years after an activity is retired, and the personal-data
 * breach workflow with its deadline to tell the authority.
 */
import { z } from "zod";
import type { PERSONAL_DATA_PROTECTIONS } from "../constants/privacy-governance";
import {
  BREACH_NOTICE_METHODS,
  BREACH_REFERENCE_MAX,
  BREACH_RISKS,
  BREACH_STATUSES,
  BREACH_TEXT_MAX,
  BREACH_TITLE_MAX,
  DATA_REQUEST_CHANNELS,
  DATA_REQUEST_STATUSES,
  DATA_REQUEST_TEXT_MAX,
  DATA_REQUEST_TYPES,
  DATA_SUBJECT_KINDS,
  IDENTITY_CHECK_METHODS,
  LAWFUL_BASES,
  PERSONAL_DATA_CLASSES,
  PROCESSING_NAME_MAX,
  PROCESSING_RECIPIENT_MAX,
  PROCESSING_RECIPIENTS_MAX,
  PROCESSING_TEXT_MAX,
} from "../constants/privacy-governance";
import { idSchema, instantSchema, listQuerySchema, textSchema } from "./common";
import type { BranchRefDto, UserRefDto } from "./purchasing";
export {
  BREACH_NOTICE_METHOD_LABELS,
  breachNoticesFor,
  BREACH_NOTICE_METHODS,
  BREACH_REFERENCE_MAX,
  BREACH_RISK_LABELS,
  BREACH_RISKS,
  BREACH_STATUS_LABELS,
  BREACH_STATUSES,
  BREACH_TEXT_MAX,
  BREACH_TITLE_MAX,
  DATA_REQUEST_CHANNEL_LABELS,
  DATA_REQUEST_CHANNELS,
  DATA_REQUEST_STATUS_LABELS,
  DATA_REQUEST_STATUSES,
  DATA_REQUEST_TEXT_MAX,
  DATA_REQUEST_TYPE_LABELS,
  DATA_REQUEST_TYPES,
  DATA_SUBJECT_KIND_LABELS,
  IDENTITY_CHECK_METHOD_LABELS,
  IDENTITY_CHECK_METHODS,
  DATA_SUBJECT_KINDS,
  LAWFUL_BASES,
  LAWFUL_BASIS_LABELS,
  PERSONAL_DATA_CLASS_LABELS,
  PERSONAL_DATA_CLASSES,
  PERSONAL_DATA_PROTECTION_LABELS,
  PERSONAL_DATA_PROTECTIONS,
  PROCESSING_NAME_MAX,
  PROCESSING_RECIPIENT_MAX,
  PROCESSING_RECIPIENTS_MAX,
  PROCESSING_REGISTER_KEEP_YEARS,
  PROCESSING_TEXT_MAX,
} from "../constants/privacy-governance";

export type PersonalDataClass = (typeof PERSONAL_DATA_CLASSES)[number];
export type DataSubjectKind = (typeof DATA_SUBJECT_KINDS)[number];
export type PersonalDataProtection = (typeof PERSONAL_DATA_PROTECTIONS)[number];
export type LawfulBasis = (typeof LAWFUL_BASES)[number];
export type BreachRisk = (typeof BREACH_RISKS)[number];
export type BreachStatus = (typeof BREACH_STATUSES)[number];
export type BreachNoticeMethod = (typeof BREACH_NOTICE_METHODS)[number];
export type DataRequestType = (typeof DATA_REQUEST_TYPES)[number];
export type DataRequestChannel = (typeof DATA_REQUEST_CHANNELS)[number];
export type DataRequestStatus = (typeof DATA_REQUEST_STATUSES)[number];
export type IdentityCheckMethod = (typeof IDENTITY_CHECK_METHODS)[number];

const classesSchema = z
  .array(z.enum(PERSONAL_DATA_CLASSES))
  .min(1)
  .max(PERSONAL_DATA_CLASSES.length);
const longText = textSchema(PROCESSING_TEXT_MAX);

/** The content of one version of a processing activity. */
const processingFields = {
  name: textSchema(PROCESSING_NAME_MAX),
  purpose: longText,
  lawfulBasis: z.enum(LAWFUL_BASES),
  subjects: z.array(z.enum(DATA_SUBJECT_KINDS)).min(1).max(DATA_SUBJECT_KINDS.length),
  dataClasses: classesSchema,
  /** Who receives the data: processors (SMS gateway, couriers) and authorities. */
  recipients: z.array(textSchema(PROCESSING_RECIPIENT_MAX)).max(PROCESSING_RECIPIENTS_MAX),
  /** Where data leaves Bangladesh and the safeguard; null = it does not. */
  transfersAbroad: textSchema(PROCESSING_TEXT_MAX).nullable().default(null),
  retention: longText,
  securityMeasures: longText,
  ownerId: idSchema,
};

export const createProcessingActivityBodySchema = z.strictObject({
  id: idSchema,
  ...processingFields,
});

/** A new version of an activity; `version` is the one the editor saw (stale edits are refused). */
export const reviseProcessingActivityBodySchema = z.strictObject({
  version: z.int().min(1),
  ...processingFields,
  changeNote: longText,
});

export const retireProcessingActivityBodySchema = z.strictObject({
  version: z.int().min(1),
  reason: longText,
});

export const processingActivityListQuerySchema = listQuerySchema({
  sort: ["name", "recordedAt"],
  defaultSort: "name",
  filters: {
    status: z.enum(["current", "retired", "all"]).default("current"),
    subject: z.enum(DATA_SUBJECT_KINDS).optional(),
    dataClass: z.enum(PERSONAL_DATA_CLASSES).optional(),
  },
});

export interface ProcessingActivityVersionDto {
  readonly activityId: string;
  readonly version: number;
  readonly name: string;
  readonly purpose: string;
  readonly lawfulBasis: LawfulBasis;
  readonly subjects: readonly DataSubjectKind[];
  readonly dataClasses: readonly PersonalDataClass[];
  readonly recipients: readonly string[];
  readonly transfersAbroad: string | null;
  readonly retention: string;
  readonly securityMeasures: string;
  readonly owner: UserRefDto;
  readonly changeNote: string | null;
  /** Set on the version that retired the activity. */
  readonly retiredReason: string | null;
  readonly recordedBy: UserRefDto;
  readonly recordedAt: string;
}

export interface ProcessingActivityDto extends ProcessingActivityVersionDto {
  readonly status: "current" | "retired";
  /** The earliest the register may drop a retired activity (CUS-14: at least five years). */
  readonly keepUntil: string | null;
}

/** Report a suspected breach: anyone who can see personal data may (`breach.report`). */
export const reportBreachBodySchema = z.strictObject({
  id: idSchema,
  title: textSchema(BREACH_TITLE_MAX),
  description: textSchema(BREACH_TEXT_MAX),
  /** When it was found; the authority deadline runs from here. */
  detectedAt: instantSchema,
  branchId: idSchema.nullable().default(null),
  dataClasses: z.array(z.enum(PERSONAL_DATA_CLASSES)).max(PERSONAL_DATA_CLASSES.length).default([]),
});

export const assessBreachBodySchema = z.strictObject({
  risk: z.enum(BREACH_RISKS),
  dataClasses: classesSchema,
  /** How many people are or may be affected; null = not known yet. */
  subjectsAffected: z.int().min(0).nullable(),
  note: textSchema(BREACH_TEXT_MAX),
});

export const notifyAuthorityBodySchema = z.strictObject({
  notifiedAt: instantSchema,
  reference: textSchema(BREACH_REFERENCE_MAX),
  note: textSchema(BREACH_TEXT_MAX),
});

export const notifySubjectsBodySchema = z.strictObject({
  notifiedAt: instantSchema,
  method: z.enum(BREACH_NOTICE_METHODS),
  subjectsNotified: z.int().min(0),
  note: textSchema(BREACH_TEXT_MAX),
});

export const breachNoteBodySchema = z.strictObject({ note: textSchema(BREACH_TEXT_MAX) });

export const closeBreachBodySchema = z.strictObject({
  lessons: textSchema(BREACH_TEXT_MAX),
});

export const breachListQuerySchema = listQuerySchema({
  sort: ["detectedAt", "authorityDueAt"],
  defaultSort: "-detectedAt",
  filters: {
    status: z.enum([...BREACH_STATUSES, "active"]).optional(),
    risk: z.enum(BREACH_RISKS).optional(),
  },
});

export type BreachEventKind =
  | "reported"
  | "assessed"
  | "authority_notified"
  | "subjects_notified"
  | "contained"
  | "note"
  | "closed";

export interface BreachEventDto {
  readonly kind: BreachEventKind;
  readonly note: string | null;
  readonly by: UserRefDto;
  readonly at: string;
}

export interface BreachIncidentDto {
  readonly id: string;
  readonly number: string;
  readonly title: string;
  readonly description: string;
  readonly branch: BranchRefDto | null;
  readonly status: BreachStatus;
  readonly risk: BreachRisk | null;
  readonly dataClasses: readonly PersonalDataClass[];
  readonly subjectsAffected: number | null;
  readonly detectedAt: string;
  readonly reportedBy: UserRefDto;
  /** detectedAt + `security.breachAuthorityHours`. */
  readonly authorityDueAt: string;
  /** Whether the risk needs the authority told, and the people affected told. */
  readonly authorityNoticeRequired: boolean;
  readonly subjectsNoticeRequired: boolean;
  readonly authorityNotifiedAt: string | null;
  readonly authorityReference: string | null;
  readonly subjectsNotifiedAt: string | null;
  readonly subjectsNoticeMethod: BreachNoticeMethod | null;
  readonly subjectsNotified: number | null;
  /** The authority deadline passed without a notice the risk needs. */
  readonly overdue: boolean;
  readonly closedAt: string | null;
  readonly lessons: string | null;
  readonly events: readonly BreachEventDto[];
}

/** CUS-11: one column of the personal-data map (`GET /privacy/data-map`). */
export interface PersonalDataFieldDto {
  readonly table: string;
  readonly column: string;
  readonly label: string;
  readonly dataClass: PersonalDataClass;
  readonly subject: DataSubjectKind;
  /** What erasing a customer does to it: blank, null, replace with a placeholder, or keep. */
  readonly onErase: "blank" | "null" | "replace" | "keep";
  readonly keepReason: string | null;
  readonly readPermission: string | null;
  /**
   * CUS-12 (D-244): `sealed` — encrypted at rest and opened only by the API; `search_index` — a
   * keyed hash that finds a sealed value and cannot be read back; `plain` — stored as written.
   */
  readonly protection: PersonalDataProtection;
}

/* ---------- CUS-09 data subject requests, CUS-10 erasure ---------- */

const requestText = textSchema(DATA_REQUEST_TEXT_MAX);

/** Staff take a request (counter, phone, email, letter). */
export const createDataRequestBodySchema = z.strictObject({
  id: idSchema,
  customerId: idSchema,
  type: z.enum(DATA_REQUEST_TYPES),
  channel: z.enum(DATA_REQUEST_CHANNELS),
  details: requestText,
});

/** A signed-in customer asks from the app or online account; their sign-in is the identity check. */
export const ownDataRequestBodySchema = z.strictObject({
  id: idSchema,
  type: z.enum(DATA_REQUEST_TYPES),
  details: requestText,
  channel: z.enum(["app", "web"]).default("web"),
});

export const verifyDataRequestBodySchema = z.strictObject({
  method: z.enum(IDENTITY_CHECK_METHODS),
  note: requestText,
});

/** What was done; for a correction, what changed. Erasure and objection run when fulfilled. */
export const fulfilDataRequestBodySchema = z.strictObject({ response: requestText });

export const rejectDataRequestBodySchema = z.strictObject({ reason: requestText });

/** Erase a customer outside a request (staff, `privacy.manage`). */
export const eraseCustomerBodySchema = z.strictObject({ reason: requestText });

export const dataRequestListQuerySchema = listQuerySchema({
  sort: ["receivedAt", "dueAt"],
  defaultSort: "dueAt",
  filters: {
    status: z.enum([...DATA_REQUEST_STATUSES, "open"]).default("open"),
    type: z.enum(DATA_REQUEST_TYPES).optional(),
    customerId: idSchema.optional(),
  },
});

export interface DataRequestDto {
  readonly id: string;
  readonly number: string;
  readonly customer: { readonly id: string; readonly code: string; readonly name: string };
  readonly type: DataRequestType;
  readonly channel: DataRequestChannel;
  readonly details: string;
  readonly status: DataRequestStatus;
  readonly receivedAt: string;
  /** receivedAt + `security.privacyRequestDays`. */
  readonly dueAt: string;
  readonly overdue: boolean;
  readonly receivedBy: UserRefDto | null;
  readonly verifiedBy: UserRefDto | null;
  readonly verifiedAt: string | null;
  readonly verifyMethod: IdentityCheckMethod | null;
  readonly verifyNote: string | null;
  readonly closedBy: UserRefDto | null;
  readonly closedAt: string | null;
  readonly response: string | null;
  readonly rejectedReason: string | null;
}

/** Why a customer cannot be erased now (CUS-10). */
export type ErasureBlocker =
  | "legal_hold"
  | "credit_balance"
  | "store_credit"
  | "stored_value"
  | "open_orders"
  | "already_erased";
