/**
 * Compliance calendar module (task 6.E9, D-155): the licence register with renewal tasks
 * (CMP-01, CMP-02), the weighing-scale register (CMP-03), inspections and fines (CMP-04) and the
 * tax and VAT filing calendar (CMP-05).
 */
import { z } from "zod";
import { paisa } from "../money";
import {
  businessDateSchema,
  idSchema,
  listQuerySchema,
  nonNegativePaisaSchema,
  nullableTextSchema,
  positiveMilliQtySchema,
  textSchema,
} from "./common";
import type { BranchRefDto, UserRefDto } from "./purchasing";

/** A dated document's state on a day, with the notice window. */
export const EXPIRY_STATES = ["valid", "expiring", "expired", "no_expiry"] as const;
export type ExpiryState = (typeof EXPIRY_STATES)[number];

export function expiryState(
  expiresOn: string | null,
  today: string,
  noticeDays: number,
): ExpiryState {
  if (expiresOn === null) return "no_expiry";
  if (expiresOn < today) return "expired";
  const notice = new Date(Date.parse(`${today}T00:00:00Z`) + noticeDays * 86_400_000)
    .toISOString()
    .slice(0, 10);
  return expiresOn <= notice ? "expiring" : "valid";
}

// CMP-01 / CMP-02: licences ---------------------------------------------------------------------

export const LICENCE_KINDS = [
  "trade_licence",
  "fire_licence",
  "bfsa_registration",
  "bsti_packaging",
  "dbid",
  "environment_clearance",
  "drug_licence",
  "other",
] as const;
export type LicenceKind = (typeof LICENCE_KINDS)[number];

export const LICENCE_KIND_LABELS: Readonly<Record<LicenceKind, string>> = {
  trade_licence: "Trade licence",
  fire_licence: "Fire licence",
  bfsa_registration: "BFSA food business registration",
  bsti_packaging: "BSTI packaging / labelling licence",
  dbid: "DBID (e-commerce) registration",
  environment_clearance: "Environmental clearance",
  drug_licence: "Drug licence",
  other: "Other permit",
};

const licenceScope = {
  /** Exactly one: a company-level licence (legal entity) or a site's (branch, warehouse, dark store). */
  legalEntityId: idSchema.nullable().default(null),
  branchId: idSchema.nullable().default(null),
};

export const createLicenceBodySchema = z
  .strictObject({
    id: idSchema,
    kind: z.enum(LICENCE_KINDS),
    title: textSchema(160),
    number: textSchema(80),
    authority: nullableTextSchema(160).default(null),
    ...licenceScope,
    issuedOn: businessDateSchema.nullable().default(null),
    expiresOn: businessDateSchema.nullable().default(null),
    /** How many days before expiry the renewal task opens. */
    renewalLeadDays: z.int().min(1).max(365).default(60),
    /** Scans (`document_attachment` uploads). */
    fileIds: z.array(idSchema).max(10).default([]),
    note: nullableTextSchema(1000).default(null),
    /** The licence this one renews: it is superseded and its task closed. */
    renewsLicenceId: idSchema.nullable().default(null),
  })
  .refine((body) => (body.legalEntityId === null) !== (body.branchId === null), {
    error: "Choose either the company or one site",
    path: ["branchId"],
  })
  .refine(
    (body) => body.issuedOn === null || body.expiresOn === null || body.expiresOn >= body.issuedOn,
    { error: "Expires before it was issued", path: ["expiresOn"] },
  );

export const licenceListQuerySchema = listQuerySchema({
  sort: ["expiresOn", "kind"],
  defaultSort: "expiresOn",
  filters: {
    kind: z.enum(LICENCE_KINDS).optional(),
    branchId: idSchema.optional(),
    legalEntityId: idSchema.optional(),
    state: z.enum(EXPIRY_STATES).optional(),
    active: z.enum(["true", "false", "all"]).default("true"),
  },
});

export interface LicenceDto {
  readonly id: string;
  readonly kind: LicenceKind;
  readonly title: string;
  readonly number: string;
  readonly authority: string | null;
  readonly legalEntity: { readonly id: string; readonly name: string } | null;
  readonly branch: BranchRefDto | null;
  readonly issuedOn: string | null;
  readonly expiresOn: string | null;
  readonly renewalLeadDays: number;
  readonly state: ExpiryState;
  /** Days until it expires (negative once expired); null without an expiry. */
  readonly daysToExpiry: number | null;
  readonly fileIds: readonly string[];
  readonly note: string | null;
  readonly isActive: boolean;
  readonly renewsLicenceId: string | null;
  readonly renewedById: string | null;
  readonly openTaskId: string | null;
  readonly createdAt: string;
}

// CMP-03: weighing scales ---------------------------------------------------------------------

export const createScaleBodySchema = z.strictObject({
  id: idSchema,
  branchId: idSchema,
  serialNo: textSchema(60),
  make: nullableTextSchema(80).default(null),
  model: nullableTextSchema(80).default(null),
  /** The most it weighs, in milli-units of kilograms. */
  capacityMilli: positiveMilliQtySchema.nullable().default(null),
  location: nullableTextSchema(120).default(null),
  verificationNo: textSchema(60),
  verifiedOn: businessDateSchema,
  expiresOn: businessDateSchema,
  fileIds: z.array(idSchema).max(10).default([]),
  note: nullableTextSchema(500).default(null),
});

/** A new verification (BSTI weights and measures) of a scale. */
export const verifyScaleBodySchema = z
  .strictObject({
    verificationNo: textSchema(60),
    verifiedOn: businessDateSchema,
    expiresOn: businessDateSchema,
    fileIds: z.array(idSchema).max(10).default([]),
  })
  .refine((body) => body.expiresOn > body.verifiedOn, {
    error: "Expires before it was verified",
    path: ["expiresOn"],
  });

export const scaleListQuerySchema = listQuerySchema({
  sort: ["expiresOn", "serialNo"],
  defaultSort: "expiresOn",
  filters: {
    branchId: idSchema.optional(),
    state: z.enum(EXPIRY_STATES).optional(),
    active: z.enum(["true", "false", "all"]).default("true"),
  },
});

export interface ScaleDto {
  readonly id: string;
  readonly branch: BranchRefDto;
  readonly serialNo: string;
  readonly make: string | null;
  readonly model: string | null;
  readonly capacityMilli: number | null;
  readonly location: string | null;
  readonly verificationNo: string;
  readonly verifiedOn: string;
  readonly expiresOn: string;
  readonly state: ExpiryState;
  readonly daysToExpiry: number;
  readonly isActive: boolean;
  readonly note: string | null;
  readonly verifications: readonly {
    readonly verificationNo: string;
    readonly verifiedOn: string;
    readonly expiresOn: string;
    readonly fileIds: readonly string[];
    readonly recordedAt: string;
  }[];
  readonly openTaskId: string | null;
}

// CMP-02: renewal tasks -----------------------------------------------------------------------

export const COMPLIANCE_TASK_STATUSES = ["open", "done", "cancelled"] as const;
export type ComplianceTaskStatus = (typeof COMPLIANCE_TASK_STATUSES)[number];

export const updateComplianceTaskBodySchema = z.strictObject({
  status: z.enum(["open", "done", "cancelled"]).optional(),
  assigneeUserId: idSchema.nullable().optional(),
  note: nullableTextSchema(1000).optional(),
});

export const complianceTaskListQuerySchema = listQuerySchema({
  sort: ["dueOn"],
  defaultSort: "dueOn",
  filters: {
    status: z.enum(COMPLIANCE_TASK_STATUSES).optional(),
    branchId: idSchema.optional(),
    mine: z.enum(["true", "false"]).optional(),
  },
});

export interface ComplianceTaskDto {
  readonly id: string;
  readonly subjectType: "licence" | "scale";
  readonly subjectId: string;
  readonly title: string;
  readonly branch: BranchRefDto | null;
  readonly dueOn: string;
  readonly status: ComplianceTaskStatus;
  readonly overdue: boolean;
  readonly assignee: UserRefDto | null;
  readonly note: string | null;
  readonly createdAt: string;
  readonly closedAt: string | null;
}

// CMP-04: inspections and fines -----------------------------------------------------------------

export const INSPECTION_AUTHORITIES = [
  "mobile_court",
  "consumer_rights",
  "bsti",
  "bfsa",
  "city_corporation",
  "fire_service",
  "vat",
  "labour",
  "environment",
  "other",
] as const;
export type InspectionAuthority = (typeof INSPECTION_AUTHORITIES)[number];

export const INSPECTION_AUTHORITY_LABELS: Readonly<Record<InspectionAuthority, string>> = {
  mobile_court: "Mobile court",
  consumer_rights: "Consumer rights (DNCRP)",
  bsti: "BSTI",
  bfsa: "BFSA",
  city_corporation: "City corporation / pourashava",
  fire_service: "Fire service",
  vat: "VAT office",
  labour: "Labour inspection (DIFE)",
  environment: "Department of Environment",
  other: "Other",
};

export const INSPECTION_OUTCOMES = ["no_issue", "warning", "fine", "sealed", "other"] as const;
export type InspectionOutcome = (typeof INSPECTION_OUTCOMES)[number];

export const createInspectionBodySchema = z
  .strictObject({
    id: idSchema,
    branchId: idSchema,
    visitedOn: businessDateSchema,
    authority: z.enum(INSPECTION_AUTHORITIES),
    officerName: nullableTextSchema(120).default(null),
    caseNo: nullableTextSchema(60).default(null),
    findings: textSchema(4000),
    outcome: z.enum(INSPECTION_OUTCOMES),
    finePaisa: nonNegativePaisaSchema.default(paisa(0)),
    correctiveActions: nullableTextSchema(4000).default(null),
    followUpOn: businessDateSchema.nullable().default(null),
    fileIds: z.array(idSchema).max(10).default([]),
  })
  .refine((body) => (body.outcome === "fine") === body.finePaisa > 0, {
    error: "A fine has an amount; other outcomes have none",
    path: ["finePaisa"],
  });

export const payFineBodySchema = z.strictObject({
  /** The payment's id (idempotency). */
  id: idSchema,
  cashAccountId: idSchema,
  paidOn: businessDateSchema,
  reference: textSchema(60),
});

export const closeFollowUpBodySchema = z.strictObject({ note: textSchema(1000) });

export const inspectionListQuerySchema = listQuerySchema({
  sort: ["visitedOn"],
  defaultSort: "-visitedOn",
  filters: {
    branchId: idSchema.optional(),
    authority: z.enum(INSPECTION_AUTHORITIES).optional(),
    outcome: z.enum(INSPECTION_OUTCOMES).optional(),
    unpaid: z.enum(["true", "false"]).optional(),
  },
});

export interface InspectionDto {
  readonly id: string;
  readonly branch: BranchRefDto;
  readonly visitedOn: string;
  readonly authority: InspectionAuthority;
  readonly officerName: string | null;
  readonly caseNo: string | null;
  readonly findings: string;
  readonly outcome: InspectionOutcome;
  readonly finePaisa: number;
  readonly fine: {
    readonly paidOn: string;
    readonly reference: string;
    readonly cashAccountId: string;
    readonly journalEntryId: string;
  } | null;
  readonly correctiveActions: string | null;
  readonly followUpOn: string | null;
  readonly followUpClosedOn: string | null;
  readonly followUpNote: string | null;
  readonly fileIds: readonly string[];
  readonly createdAt: string;
  readonly createdBy: UserRefDto | null;
}

// CMP-05: filing calendar -----------------------------------------------------------------------

export const FILING_KINDS = [
  "vat_return",
  "vds_deposit",
  "tds_deposit",
  "salary_tax_deposit",
  "tds_quarterly_return",
] as const;
export type FilingKind = (typeof FILING_KINDS)[number];

export const FILING_KIND_LABELS: Readonly<Record<FilingKind, string>> = {
  vat_return: "VAT return (Mushak-9.1)",
  vds_deposit: "VDS deposit",
  tds_deposit: "TDS deposit",
  salary_tax_deposit: "Salary tax deposit",
  tds_quarterly_return: "Withholding tax return (quarterly)",
};

/** Filings marked by hand (deposits are known from the books). */
export const MARKED_FILING_KINDS = ["vat_return", "tds_quarterly_return"] as const;

export const recordFilingBodySchema = z
  .strictObject({
    id: idSchema,
    kind: z.enum(MARKED_FILING_KINDS),
    /** `YYYY-MM` for a VAT return, `YYYY-Qn` (fiscal quarter n of the year starting July YYYY) for a quarterly return. */
    period: z.string().regex(/^\d{4}-(0[1-9]|1[0-2]|Q[1-4])$/, { error: "Use YYYY-MM or YYYY-Qn" }),
    /** VAT returns are per legal entity (BIN); null for the main entity. */
    legalEntityId: idSchema.nullable().default(null),
    filedOn: businessDateSchema,
    /** The acknowledgement / submission number. */
    reference: textSchema(80),
    note: nullableTextSchema(500).default(null),
  })
  .refine((body) => (body.kind === "vat_return") === /^\d{4}-(0[1-9]|1[0-2])$/.test(body.period), {
    error: "A VAT return is for a month; a quarterly return for a quarter",
    path: ["period"],
  });

export const filingCalendarQuerySchema = z.strictObject({
  from: businessDateSchema,
  to: businessDateSchema,
});

export const FILING_STATUSES = ["done", "upcoming", "due", "overdue"] as const;
export type FilingStatus = (typeof FILING_STATUSES)[number];

export interface FilingCalendarItemDto {
  readonly kind: FilingKind;
  readonly period: string;
  readonly legalEntity: { readonly id: string; readonly name: string } | null;
  readonly dueOn: string;
  readonly status: FilingStatus;
  readonly doneOn: string | null;
  readonly reference: string | null;
  /** For deposits: what is still to be deposited. */
  readonly outstandingPaisa: number | null;
}

/** Due within a week counts as `due`; before that `upcoming`. */
export function filingStatus(dueOn: string, doneOn: string | null, today: string): FilingStatus {
  if (doneOn !== null) return "done";
  if (dueOn < today) return "overdue";
  const week = new Date(Date.parse(`${today}T00:00:00Z`) + 7 * 86_400_000)
    .toISOString()
    .slice(0, 10);
  return dueOn <= week ? "due" : "upcoming";
}

/** The fiscal quarter (`YYYY-Qn`, year = the fiscal year's start) a month falls in. */
export function fiscalQuarterOf(month: string): string {
  const year = Number(month.slice(0, 4));
  const m = Number(month.slice(5, 7));
  const fy = m >= 7 ? year : year - 1;
  return `${fy}-Q${Math.floor(((m - 7 + 12) % 12) / 3) + 1}`;
}

// CMP-02: dashboard ----------------------------------------------------------------------------

export interface ComplianceDashboardDto {
  /** Sites operating with an expired licence or scale. */
  readonly expiredSites: readonly {
    readonly branch: BranchRefDto;
    readonly licences: readonly {
      readonly id: string;
      readonly title: string;
      readonly expiresOn: string;
    }[];
    readonly scales: readonly {
      readonly id: string;
      readonly serialNo: string;
      readonly expiresOn: string;
    }[];
  }[];
  readonly counts: {
    readonly licencesExpired: number;
    readonly licencesExpiring: number;
    readonly scalesExpired: number;
    readonly scalesExpiring: number;
    readonly openTasks: number;
    readonly overdueTasks: number;
    readonly unpaidFines: number;
    readonly unpaidFinesPaisa: number;
    readonly followUpsDue: number;
    readonly overdueFilings: number;
  };
}
