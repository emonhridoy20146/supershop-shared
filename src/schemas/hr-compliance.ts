/**
 * HR compliance (task 6.E8, D-153): written consents (night work for women, HRM-14; digital wage
 * payment, HRM-18) and the harassment complaint committee with its case register (HRM-19).
 */
import { z } from "zod";
import {
  businessDateSchema,
  idSchema,
  listQuerySchema,
  nullableTextSchema,
  textSchema,
} from "./common";
import { EMPLOYEE_GENDERS, HR_CASE_STATUSES, type HrCaseStatus } from "./hr";
import type { UserRefDto } from "./purchasing";
import {
  COMMITTEE_ROLES,
  CONSENT_KINDS,
  type COMMITTEE_PROBLEMS,
} from "../constants/hr-compliance";
export {
  COMMITTEE_PROBLEMS,
  COMMITTEE_PROBLEM_LABELS,
  COMMITTEE_ROLES,
  CONSENT_KINDS,
  CONSENT_KIND_LABELS,
  HR_CASE_INQUIRY_WORKING_DAYS,
  HR_CASE_NEXT,
  NIGHT_FROM,
  NIGHT_TO,
  committeeProblems,
  consentCovers,
  shiftTouchesNight,
} from "../constants/hr-compliance";
export type ConsentKind = (typeof CONSENT_KINDS)[number];

export const grantConsentBodySchema = z.strictObject({
  id: idSchema,
  kind: z.enum(CONSENT_KINDS),
  grantedOn: businessDateSchema,
  /** The signed form (an `employee_document` upload). */
  fileId: idSchema.nullable().default(null),
});

export const revokeConsentBodySchema = z.strictObject({ revokedOn: businessDateSchema });

export interface EmployeeConsentDto {
  readonly id: string;
  readonly employeeId: string;
  readonly kind: ConsentKind;
  readonly grantedOn: string;
  readonly revokedOn: string | null;
  readonly fileId: string | null;
  readonly recordedBy: UserRefDto | null;
  readonly createdAt: string;
}
export type CommitteeRole = (typeof COMMITTEE_ROLES)[number];

export const addCommitteeMemberBodySchema = z
  .strictObject({
    id: idSchema,
    /** A staff member; null for someone from outside the business. */
    employeeId: idSchema.nullable().default(null),
    name: textSchema(120),
    gender: z.enum(EMPLOYEE_GENDERS),
    role: z.enum(COMMITTEE_ROLES),
    /** For an outside member: the organisation (ideally one working on gender issues). */
    organisation: nullableTextSchema(160).default(null),
    phone: nullableTextSchema(20).default(null),
    fromDate: businessDateSchema,
  })
  .refine((body) => body.role !== "external_member" || body.employeeId === null, {
    error: "An outside member is not an employee",
    path: ["employeeId"],
  });

export const endCommitteeMemberBodySchema = z.strictObject({ toDate: businessDateSchema });

export interface CommitteeMemberDto {
  readonly id: string;
  readonly employeeId: string | null;
  readonly name: string;
  readonly gender: (typeof EMPLOYEE_GENDERS)[number];
  readonly role: CommitteeRole;
  readonly organisation: string | null;
  readonly phone: string | null;
  readonly fromDate: string;
  readonly toDate: string | null;
}
export type CommitteeProblem = (typeof COMMITTEE_PROBLEMS)[number];

export interface CommitteeDto {
  readonly members: readonly CommitteeMemberDto[];
  readonly problems: readonly CommitteeProblem[];
}

export const createHrCaseBodySchema = z
  .strictObject({
    id: idSchema,
    receivedOn: businessDateSchema,
    complainantEmployeeId: idSchema.nullable().default(null),
    /** When the complainant is not an employee (a customer, a supplier's staff). */
    complainantName: nullableTextSchema(120).default(null),
    respondentEmployeeId: idSchema.nullable().default(null),
    respondentName: nullableTextSchema(120).default(null),
    summary: textSchema(4000),
  })
  .refine((body) => body.complainantEmployeeId !== null || body.complainantName !== null, {
    error: "Name the complainant",
    path: ["complainantName"],
  });

/** A step in the case: a note, optionally moving the case on. */
export const addHrCaseEventBodySchema = z
  .strictObject({
    note: textSchema(4000),
    status: z.enum(HR_CASE_STATUSES).optional(),
    /** Required when the case is resolved or dismissed. */
    outcome: nullableTextSchema(4000).default(null),
    /** Extends the inquiry to 60 working days (with the reason in the note). */
    extend: z.boolean().default(false),
  })
  .refine(
    (body) => (body.status !== "resolved" && body.status !== "dismissed") || body.outcome !== null,
    { error: "Record the outcome", path: ["outcome"] },
  );

export const hrCaseListQuerySchema = listQuerySchema({
  sort: ["receivedOn"],
  defaultSort: "-receivedOn",
  filters: {
    status: z.enum(HR_CASE_STATUSES).optional(),
  },
});

export interface HrCaseDto {
  readonly id: string;
  readonly number: string;
  readonly receivedOn: string;
  readonly complainant: { readonly employeeId: string | null; readonly name: string };
  readonly respondent: { readonly employeeId: string | null; readonly name: string | null };
  readonly summary: string;
  readonly status: HrCaseStatus;
  readonly outcome: string | null;
  readonly closedOn: string | null;
  /** The last day of the inquiry (30 working days, 60 once extended). */
  readonly dueOn: string;
  readonly extended: boolean;
  readonly overdue: boolean;
  readonly events: readonly {
    readonly id: string;
    readonly note: string;
    readonly at: string;
    readonly by: UserRefDto | null;
  }[];
  readonly createdAt: string;
}
