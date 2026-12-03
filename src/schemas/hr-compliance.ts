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
import { EMPLOYEE_GENDERS, HR_CASE_STATUSES, minutesOf, type HrCaseStatus } from "./hr";
import type { UserRefDto } from "./purchasing";

// Consents (HRM-14, HRM-18) -----------------------------------------------------------------------

export const CONSENT_KINDS = ["night_work", "digital_wage"] as const;
export type ConsentKind = (typeof CONSENT_KINDS)[number];

export const CONSENT_KIND_LABELS: Readonly<Record<ConsentKind, string>> = {
  night_work: "Night work between 10 pm and 6 am",
  digital_wage: "Wages paid by bank or mobile wallet",
};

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

/** Whether a consent of the kind covers the day. */
export function consentCovers(
  consents: readonly { kind: string; grantedOn: string; revokedOn: string | null }[],
  kind: ConsentKind,
  date: string,
): boolean {
  return consents.some(
    (consent) =>
      consent.kind === kind &&
      consent.grantedOn <= date &&
      (consent.revokedOn === null || consent.revokedOn > date),
  );
}

/** The night window of the Labour Act (s. 109): 10 pm to 6 am. */
export const NIGHT_FROM = "22:00";
export const NIGHT_TO = "06:00";

/** Whether a shift (start, end; an end at or before the start runs past midnight) touches 22:00–06:00. */
export function shiftTouchesNight(start: string, end: string): boolean {
  const from = minutesOf(start);
  let to = minutesOf(end);
  if (to <= from) to += 24 * 60;
  const windows: readonly [number, number][] = [
    [0, 6 * 60],
    [22 * 60, 30 * 60],
    [46 * 60, 48 * 60],
  ];
  return windows.some(([lo, hi]) => from < hi && to > lo);
}

// Harassment complaint committee (HRM-19) -------------------------------------------------------

export const COMMITTEE_ROLES = ["chair", "member", "external_member"] as const;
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

export const COMMITTEE_PROBLEMS = [
  "fewer_than_five",
  "women_not_majority",
  "chair_not_woman",
  "no_chair",
  "fewer_than_two_external",
] as const;
export type CommitteeProblem = (typeof COMMITTEE_PROBLEMS)[number];

export const COMMITTEE_PROBLEM_LABELS: Readonly<Record<CommitteeProblem, string>> = {
  fewer_than_five: "The committee needs at least five members",
  women_not_majority: "Most members must be women",
  chair_not_woman: "The chair must be a woman",
  no_chair: "The committee has no chair",
  fewer_than_two_external: "At least two members must come from outside the business",
};

/**
 * The High Court guideline (BNWLA v. Bangladesh, 2009): at least five members, most of them
 * women, a woman as chair, and at least two from outside the organisation.
 */
export function committeeProblems(
  members: readonly { gender: string; role: CommitteeRole }[],
): CommitteeProblem[] {
  const problems: CommitteeProblem[] = [];
  if (members.length < 5) problems.push("fewer_than_five");
  const women = members.filter((member) => member.gender === "female").length;
  if (women * 2 <= members.length) problems.push("women_not_majority");
  const chairs = members.filter((member) => member.role === "chair");
  if (chairs.length === 0) problems.push("no_chair");
  else if (chairs.some((chair) => chair.gender !== "female")) problems.push("chair_not_woman");
  if (members.filter((member) => member.role === "external_member").length < 2) {
    problems.push("fewer_than_two_external");
  }
  return problems;
}

export interface CommitteeDto {
  readonly members: readonly CommitteeMemberDto[];
  readonly problems: readonly CommitteeProblem[];
}

/** Working days the committee has to finish an inquiry (guideline: 30, extendable to 60). */
export const HR_CASE_INQUIRY_WORKING_DAYS = 30;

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

/** Which status may follow which. */
export const HR_CASE_NEXT: Readonly<Record<HrCaseStatus, readonly HrCaseStatus[]>> = {
  received: ["investigating", "dismissed"],
  investigating: ["resolved", "dismissed"],
  resolved: [],
  dismissed: [],
};
