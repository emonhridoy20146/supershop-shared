/**
 * People and payroll (HRM-01…19, phase 6): the stored values of the phase-6 HR tables.
 * Request and response schemas come with tasks 6.15–6.17. Stored values: add, never rename.
 */
import { z } from "zod";

import {
  bdPhoneSchema,
  businessDateSchema,
  idSchema,
  ifUnmodifiedSinceSchema,
  listQuerySchema,
  nonNegativePaisaSchema,
  nullableTextSchema,
  textSchema,
} from "./common";
import { tinSchema } from "./org";
import type { BranchRefDto, UserRefDto } from "./purchasing";
import { emailSchema } from "./credentials";
import {
  ATTENDANCE_STATUSES,
  EMPLOYEE_GENDERS,
  EMPLOYEE_STATUSES,
  LEAVE_REQUEST_STATUSES,
  SALARY_COMPONENTS,
  SALARY_PAYMENT_METHODS,
  type ATTENDANCE_SOURCES,
  type HR_CASE_STATUSES,
  type PAYROLL_RUN_STATUSES,
  type SEPARATION_TYPES,
} from "../constants/hr";
export {
  ATTENDANCE_SOURCES,
  ATTENDANCE_STATUSES,
  EMPLOYEE_GENDERS,
  EMPLOYEE_STATUSES,
  HR_CASE_STATUSES,
  LEAVE_REQUEST_STATUSES,
  PAYROLL_RUN_STATUSES,
  ROSTER_MAX_DAY_MINUTES,
  ROSTER_MAX_WEEK_MINUTES,
  SALARY_COMPONENTS,
  SALARY_PAYMENT_METHODS,
  SEPARATION_TYPES,
  distanceMeters,
  leaveDays,
  maskTail,
  minutesOf,
  punchesToDays,
  rosterWeekProblems,
  salaryTotals,
  shiftMinutes,
  structureOn,
} from "../constants/hr";
export type EmployeeStatus = (typeof EMPLOYEE_STATUSES)[number];
export type EmployeeGender = (typeof EMPLOYEE_GENDERS)[number];
export type SalaryComponent = (typeof SALARY_COMPONENTS)[number];
export type AttendanceSource = (typeof ATTENDANCE_SOURCES)[number];
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];
export type LeaveRequestStatus = (typeof LEAVE_REQUEST_STATUSES)[number];
export type PayrollRunStatus = (typeof PAYROLL_RUN_STATUSES)[number];
export type SalaryPaymentMethod = (typeof SALARY_PAYMENT_METHODS)[number];
export type SeparationType = (typeof SEPARATION_TYPES)[number];
export type HrCaseStatus = (typeof HR_CASE_STATUSES)[number];

// ---------------------------------------------------------------------------------------------
// Task 6.15: HR core — departments, designations, employees, documents, salary structures
// (HRM-01, HRM-02)

export const createDepartmentBodySchema = z.strictObject({ id: idSchema, name: textSchema(80) });
export const updateDepartmentBodySchema = z
  .strictObject({ name: textSchema(80).optional(), isActive: z.boolean().optional() })
  .refine((body) => body.name !== undefined || body.isActive !== undefined, {
    error: "Nothing to change",
  });

export const createDesignationBodySchema = z.strictObject({
  id: idSchema,
  name: textSchema(80),
  grade: nullableTextSchema(20).default(null),
});
export const updateDesignationBodySchema = z
  .strictObject({
    name: textSchema(80).optional(),
    grade: nullableTextSchema(20).optional(),
    isActive: z.boolean().optional(),
  })
  .refine((body) => Object.keys(body).length > 0, { error: "Nothing to change" });

export const hrLookupListQuerySchema = z.strictObject({
  status: z.enum(["active", "inactive", "all"]).default("active"),
});

export interface DepartmentDto {
  readonly id: string;
  readonly name: string;
  readonly isActive: boolean;
  readonly employeeCount: number;
}

export interface DesignationDto {
  readonly id: string;
  readonly name: string;
  readonly grade: string | null;
  readonly isActive: boolean;
  readonly employeeCount: number;
}

/** National ID: 10, 13 or 17 digits. */
export const nidSchema = z
  .string()
  .trim()
  .transform((value) => value.replace(/\D/g, ""))
  .pipe(z.string().regex(/^(\d{10}|\d{13}|\d{17})$/, { error: "An NID has 10, 13 or 17 digits" }));

export const emergencyContactSchema = z.strictObject({
  name: textSchema(120),
  phone: bdPhoneSchema,
  relation: textSchema(40),
});

const employeeCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9-]{2,16}$/, { error: "2–16 letters, digits or -" });

const employeeFields = {
  name: textSchema(120),
  gender: z.enum(EMPLOYEE_GENDERS).nullable(),
  dateOfBirth: businessDateSchema.nullable(),
  phone: bdPhoneSchema.nullable(),
  email: emailSchema.nullable(),
  nidNo: nidSchema.nullable(),
  address: nullableTextSchema(300),
  emergencyContact: emergencyContactSchema.nullable(),
  branchId: idSchema,
  departmentId: idSchema.nullable(),
  designationId: idSchema.nullable(),
  /** The staff account that clocks in and uses self-service. */
  userId: idSchema.nullable(),
  paymentMethod: z.enum(SALARY_PAYMENT_METHODS),
  bankName: nullableTextSchema(80),
  bankAccountNo: z
    .string()
    .trim()
    .regex(/^[0-9-]{6,30}$/, { error: "Digits and - only" })
    .nullable(),
  mfsProvider: nullableTextSchema(40),
  mfsNumber: bdPhoneSchema.nullable(),
  tin: tinSchema.nullable(),
};

const paidHowRefine = <
  T extends {
    paymentMethod?: string;
    bankName?: string | null;
    bankAccountNo?: string | null;
    mfsProvider?: string | null;
    mfsNumber?: string | null;
  },
>(
  body: T,
) =>
  body.paymentMethod === undefined ||
  (body.paymentMethod === "bank"
    ? Boolean(body.bankName && body.bankAccountNo)
    : body.paymentMethod === "mfs"
      ? Boolean(body.mfsProvider && body.mfsNumber)
      : true);

export const createEmployeeBodySchema = z
  .strictObject({
    id: idSchema,
    /** Generated (`E00012`) when omitted. */
    code: employeeCodeSchema.optional(),
    ...employeeFields,
    gender: employeeFields.gender.default(null),
    dateOfBirth: employeeFields.dateOfBirth.default(null),
    phone: employeeFields.phone.default(null),
    email: employeeFields.email.default(null),
    nidNo: employeeFields.nidNo.default(null),
    address: employeeFields.address.default(null),
    emergencyContact: employeeFields.emergencyContact.default(null),
    departmentId: employeeFields.departmentId.default(null),
    designationId: employeeFields.designationId.default(null),
    userId: employeeFields.userId.default(null),
    paymentMethod: employeeFields.paymentMethod.default("cash"),
    bankName: employeeFields.bankName.default(null),
    bankAccountNo: employeeFields.bankAccountNo.default(null),
    mfsProvider: employeeFields.mfsProvider.default(null),
    mfsNumber: employeeFields.mfsNumber.default(null),
    tin: employeeFields.tin.default(null),
    joinedOn: businessDateSchema,
  })
  .refine(paidHowRefine, {
    error: "A bank payment needs the bank and account; an MFS payment the provider and number",
    path: ["paymentMethod"],
  });
export type CreateEmployeeBody = z.input<typeof createEmployeeBodySchema>;

export const updateEmployeeBodySchema = z
  .strictObject({
    name: employeeFields.name.optional(),
    gender: employeeFields.gender.optional(),
    dateOfBirth: employeeFields.dateOfBirth.optional(),
    phone: employeeFields.phone.optional(),
    email: employeeFields.email.optional(),
    nidNo: employeeFields.nidNo.optional(),
    address: employeeFields.address.optional(),
    emergencyContact: employeeFields.emergencyContact.optional(),
    branchId: employeeFields.branchId.optional(),
    departmentId: employeeFields.departmentId.optional(),
    designationId: employeeFields.designationId.optional(),
    userId: employeeFields.userId.optional(),
    paymentMethod: employeeFields.paymentMethod.optional(),
    bankName: employeeFields.bankName.optional(),
    bankAccountNo: employeeFields.bankAccountNo.optional(),
    mfsProvider: employeeFields.mfsProvider.optional(),
    mfsNumber: employeeFields.mfsNumber.optional(),
    tin: employeeFields.tin.optional(),
    /** Separation is recorded by the final settlement (HRM-10), not here. */
    status: z.enum(["active", "on_leave", "suspended"]).optional(),
    ifUnmodifiedSince: ifUnmodifiedSinceSchema,
  })
  .refine((body) => Object.keys(body).some((key) => key !== "ifUnmodifiedSince"), {
    error: "Nothing to change",
  });

export const employeeListQuerySchema = listQuerySchema({
  sort: ["code", "name", "joinedOn"],
  defaultSort: "code",
  filters: {
    branchId: idSchema.optional(),
    departmentId: idSchema.optional(),
    designationId: idSchema.optional(),
    status: z.enum([...EMPLOYEE_STATUSES, "current", "all"]).default("current"),
  },
});

export interface EmployeeListItemDto {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly branch: BranchRefDto;
  readonly department: { readonly id: string; readonly name: string } | null;
  readonly designation: {
    readonly id: string;
    readonly name: string;
    readonly grade: string | null;
  } | null;
  readonly status: EmployeeStatus;
  readonly joinedOn: string;
  readonly phone: string | null;
  readonly user: { readonly id: string; readonly name: string } | null;
}

export interface EmployeeDto extends EmployeeListItemDto {
  readonly gender: EmployeeGender | null;
  readonly dateOfBirth: string | null;
  readonly email: string | null;
  /** Masked to the last four digits without `employee.manage`. */
  readonly nidNo: string | null;
  readonly address: string | null;
  readonly emergencyContact: {
    readonly name: string;
    readonly phone: string;
    readonly relation: string;
  } | null;
  readonly leftOn: string | null;
  readonly separationType: SeparationType | null;
  readonly paymentMethod: SalaryPaymentMethod;
  readonly bankName: string | null;
  /** Masked to the last four digits without `employee.manage`. */
  readonly bankAccountNo: string | null;
  readonly mfsProvider: string | null;
  /** Masked to the last four digits without `employee.manage`. */
  readonly mfsNumber: string | null;
  readonly tin: string | null;
  /** The salary in force today; only with `salary.view`. */
  readonly currentSalary?: SalaryStructureDto | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export const addEmployeeDocumentBodySchema = z.strictObject({
  id: idSchema,
  title: textSchema(120),
  /** Uploaded with purpose `employee_document`. */
  fileId: idSchema,
  expiresOn: businessDateSchema.nullable().default(null),
});

export interface EmployeeDocumentDto {
  readonly id: string;
  readonly title: string;
  readonly file: { readonly id: string; readonly name: string | null; readonly mime: string };
  readonly expiresOn: string | null;
  readonly expired: boolean;
  readonly uploadedAt: string;
  readonly uploadedBy: UserRefDto | null;
}

export const salaryComponentInputSchema = z.strictObject({
  component: z.enum(SALARY_COMPONENTS),
  label: nullableTextSchema(60).default(null),
  amountPaisa: nonNegativePaisaSchema,
});

export const createSalaryStructureBodySchema = z
  .strictObject({
    id: idSchema,
    effectiveFrom: businessDateSchema,
    components: z.array(salaryComponentInputSchema).min(1).max(20),
    note: nullableTextSchema(300).default(null),
  })
  .refine((body) => body.components.some((line) => line.component === "basic"), {
    error: "A salary has a basic",
    path: ["components"],
  })
  .refine(
    (body) =>
      body.components.filter((line) => line.component !== "other" && line.component !== "deduction")
        .length ===
      new Set(
        body.components
          .filter((line) => line.component !== "other" && line.component !== "deduction")
          .map((line) => line.component),
      ).size,
    { error: "Basic, house rent, medical and conveyance once each", path: ["components"] },
  );

export interface SalaryStructureDto {
  readonly id: string;
  readonly effectiveFrom: string;
  readonly components: readonly {
    readonly component: SalaryComponent;
    readonly label: string | null;
    readonly amountPaisa: number;
  }[];
  readonly grossPaisa: number;
  readonly deductionsPaisa: number;
  readonly netPaisa: number;
  readonly note: string | null;
  readonly createdAt: string;
  readonly createdBy: UserRefDto | null;
}

// ---------------------------------------------------------------------------------------------
// Task 6.16: rosters (HRM-03, HRM-13), attendance (HRM-04, INT-07), leave and holidays (HRM-05)

/** `HH:MM`, 24-hour. */
export const clockTimeSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, { error: "Use a time like 09:30" });

export interface RosterDay {
  readonly workDate: string;
  readonly isDayOff: boolean;
  readonly minutes: number;
}

export const setRosterBodySchema = z.strictObject({
  branchId: idSchema,
  entries: z
    .array(
      z.discriminatedUnion("kind", [
        z.strictObject({
          kind: z.literal("shift"),
          employeeId: idSchema,
          workDate: businessDateSchema,
          shiftStart: clockTimeSchema,
          shiftEnd: clockTimeSchema,
        }),
        z.strictObject({
          kind: z.literal("day_off"),
          employeeId: idSchema,
          workDate: businessDateSchema,
        }),
        /** Takes the day off the plan. */
        z.strictObject({
          kind: z.literal("clear"),
          employeeId: idSchema,
          workDate: businessDateSchema,
        }),
      ]),
    )
    .min(1)
    .max(1000)
    .refine(
      (entries) =>
        new Set(entries.map((entry) => `${entry.employeeId}|${entry.workDate}`)).size ===
        entries.length,
      { error: "Each employee and day once" },
    ),
});

export const rosterQuerySchema = z
  .strictObject({
    branchId: idSchema,
    from: businessDateSchema,
    to: businessDateSchema,
    employeeId: idSchema.optional(),
  })
  .refine((query) => query.from <= query.to, { error: "Ends before it starts", path: ["to"] });

export interface RosterEntryDto {
  readonly id: string;
  readonly employee: { readonly id: string; readonly code: string; readonly name: string };
  readonly workDate: string;
  readonly isDayOff: boolean;
  readonly shiftStart: string | null;
  readonly shiftEnd: string | null;
  readonly endsNextDay: boolean;
  readonly minutes: number;
}

export const clockBodySchema = z.strictObject({
  action: z.enum(["in", "out"]),
  source: z.enum(["pos", "phone"]),
  /** Phone clock-ins send where they are. */
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
});

export const manualAttendanceBodySchema = z
  .strictObject({
    employeeId: idSchema,
    workDate: businessDateSchema,
    /** ISO instants. */
    clockIn: z.iso.datetime({ offset: true }).nullable(),
    clockOut: z.iso.datetime({ offset: true }).nullable(),
    status: z.enum(["present", "absent", "late"]).optional(),
    note: textSchema(300),
  })
  .refine((body) => !body.clockIn || !body.clockOut || body.clockOut > body.clockIn, {
    error: "Out before in",
    path: ["clockOut"],
  });

export const attendanceQuerySchema = listQuerySchema({
  sort: ["workDate"],
  defaultSort: "-workDate",
  filters: {
    branchId: idSchema.optional(),
    employeeId: idSchema.optional(),
    status: z.enum(ATTENDANCE_STATUSES).optional(),
    from: businessDateSchema.optional(),
    to: businessDateSchema.optional(),
  },
});

export interface AttendanceDto {
  readonly id: string;
  readonly employee: { readonly id: string; readonly code: string; readonly name: string };
  readonly branch: BranchRefDto;
  readonly workDate: string;
  readonly clockIn: string | null;
  readonly clockOut: string | null;
  readonly source: AttendanceSource;
  readonly status: AttendanceStatus;
  readonly lateMinutes: number;
  readonly overtimeMinutes: number;
  readonly note: string | null;
  readonly approvedAt: string | null;
  readonly approvedBy: UserRefDto | null;
}

export interface AttendanceImportResultDto {
  readonly days: number;
  readonly created: number;
  readonly updated: number;
  /** Rows whose person or time could not be read, with the reason. */
  readonly skipped: readonly { readonly row: number; readonly reason: string }[];
}

export interface DevicePunch {
  readonly code: string;
  readonly at: string;
}

export const createLeaveTypeBodySchema = z.strictObject({
  id: idSchema,
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2,8}$/, { error: "2–8 capital letters" }),
  name: textSchema(60),
  daysPerYear: z.int().min(0).max(366),
  isPaid: z.boolean().default(true),
  isStatutory: z.boolean().default(false),
  carryForward: z.boolean().default(false),
});

export const updateLeaveTypeBodySchema = z
  .strictObject({
    name: textSchema(60).optional(),
    daysPerYear: z.int().min(0).max(366).optional(),
    isPaid: z.boolean().optional(),
    carryForward: z.boolean().optional(),
    isActive: z.boolean().optional(),
  })
  .refine((body) => Object.keys(body).length > 0, { error: "Nothing to change" });

export interface LeaveTypeDto {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly daysPerYear: number;
  readonly isPaid: boolean;
  readonly isStatutory: boolean;
  readonly carryForward: boolean;
  readonly isActive: boolean;
}

export interface LeaveBalanceDto {
  readonly leaveType: { readonly id: string; readonly code: string; readonly name: string };
  readonly year: number;
  readonly entitledDays: number;
  readonly takenDays: number;
  readonly pendingDays: number;
  readonly availableDays: number;
}

export const createLeaveRequestBodySchema = z
  .strictObject({
    id: idSchema,
    /** Omitted: the signed-in staff member's own employee record (self-service). */
    employeeId: idSchema.optional(),
    leaveTypeId: idSchema,
    fromDate: businessDateSchema,
    toDate: businessDateSchema,
    /** A single half day. */
    halfDay: z.boolean().default(false),
    reason: nullableTextSchema(300).default(null),
  })
  .refine((body) => body.toDate >= body.fromDate, {
    error: "Ends before it starts",
    path: ["toDate"],
  })
  .refine((body) => !body.halfDay || body.fromDate === body.toDate, {
    error: "A half day is one day",
    path: ["halfDay"],
  });

export const decideLeaveBodySchema = z.strictObject({
  decision: z.enum(["approve", "reject"]),
  note: nullableTextSchema(300).default(null),
});

export const leaveRequestListQuerySchema = listQuerySchema({
  sort: ["fromDate", "requestedAt"],
  defaultSort: "-fromDate",
  filters: {
    branchId: idSchema.optional(),
    employeeId: idSchema.optional(),
    status: z.enum(LEAVE_REQUEST_STATUSES).optional(),
    mine: z.enum(["true", "false"]).default("false"),
  },
});

export interface LeaveRequestDto {
  readonly id: string;
  readonly employee: { readonly id: string; readonly code: string; readonly name: string };
  readonly leaveType: {
    readonly id: string;
    readonly code: string;
    readonly name: string;
    readonly isPaid: boolean;
  };
  readonly fromDate: string;
  readonly toDate: string;
  readonly days: number;
  readonly reason: string | null;
  readonly status: LeaveRequestStatus;
  readonly requestedAt: string;
  readonly requestedBy: UserRefDto | null;
  readonly decidedAt: string | null;
  readonly decidedBy: UserRefDto | null;
  readonly decisionNote: string | null;
}

export const createHolidayBodySchema = z.strictObject({
  id: idSchema,
  date: businessDateSchema,
  name: textSchema(80),
  /** Null: every branch. */
  branchId: idSchema.nullable().default(null),
});

export const holidayQuerySchema = z.strictObject({
  year: z.coerce.number().int().min(2000).max(2200),
  branchId: idSchema.optional(),
});

export interface HolidayDto {
  readonly id: string;
  readonly date: string;
  readonly name: string;
  readonly branch: BranchRefDto | null;
}
