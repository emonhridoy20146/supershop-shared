/**
 * People and payroll (HRM-01…19, phase 6): the stored values of the phase-6 HR tables.
 * Request and response schemas come with tasks 6.15–6.17. Stored values: add, never rename.
 */
import { z } from "zod";
import { addBusinessDays } from "../dates";
import { addPaisa, paisa, subtractPaisa, type Paisa } from "../money";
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

/** HRM-01 */
export const EMPLOYEE_STATUSES = ["active", "on_leave", "suspended", "separated"] as const;
export type EmployeeStatus = (typeof EMPLOYEE_STATUSES)[number];
export const EMPLOYEE_GENDERS = ["female", "male", "other"] as const;
export type EmployeeGender = (typeof EMPLOYEE_GENDERS)[number];

/** HRM-02 */
export const SALARY_COMPONENTS = [
  "basic",
  "house_rent",
  "medical",
  "conveyance",
  "other",
  "deduction",
] as const;
export type SalaryComponent = (typeof SALARY_COMPONENTS)[number];

/** HRM-04 */
export const ATTENDANCE_SOURCES = ["pos", "phone", "device", "manual"] as const;
export type AttendanceSource = (typeof ATTENDANCE_SOURCES)[number];
export const ATTENDANCE_STATUSES = [
  "present",
  "late",
  "absent",
  "on_leave",
  "holiday",
  "pending",
] as const;
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];

/** HRM-05 */
export const LEAVE_REQUEST_STATUSES = ["requested", "approved", "rejected", "cancelled"] as const;
export type LeaveRequestStatus = (typeof LEAVE_REQUEST_STATUSES)[number];

/** HRM-07 */
export const PAYROLL_RUN_STATUSES = ["draft", "approved", "paid", "cancelled"] as const;
export type PayrollRunStatus = (typeof PAYROLL_RUN_STATUSES)[number];

/** HRM-08 / HRM-18 */
export const SALARY_PAYMENT_METHODS = ["cash", "bank", "mfs"] as const;
export type SalaryPaymentMethod = (typeof SALARY_PAYMENT_METHODS)[number];

/** HRM-10 */
export const SEPARATION_TYPES = [
  "resignation",
  "termination",
  "dismissal",
  "retirement",
  "death",
] as const;
export type SeparationType = (typeof SEPARATION_TYPES)[number];

/** HRM-19 */
export const HR_CASE_STATUSES = ["received", "investigating", "resolved", "dismissed"] as const;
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

/** Shows only the last four characters: `••••6789`. */
export function maskTail(value: string | null): string | null {
  if (value === null) return null;
  return value.length <= 4 ? "••••" : `••••${value.slice(-4)}`;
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

/** HRM-02: gross (every allowance), fixed deductions, and net of a salary structure. */
export function salaryTotals(
  components: readonly { readonly component: SalaryComponent; readonly amountPaisa: number }[],
): { grossPaisa: Paisa; deductionsPaisa: Paisa; netPaisa: Paisa } {
  const gross = addPaisa(
    paisa(0),
    ...components
      .filter((line) => line.component !== "deduction")
      .map((line) => paisa(line.amountPaisa)),
  );
  const deductions = addPaisa(
    paisa(0),
    ...components
      .filter((line) => line.component === "deduction")
      .map((line) => paisa(line.amountPaisa)),
  );
  return {
    grossPaisa: gross,
    deductionsPaisa: deductions,
    netPaisa: subtractPaisa(gross, deductions),
  };
}

/** The structure in force on a day: the latest effective on or before it. */
export function structureOn<T extends { readonly effectiveFrom: string }>(
  structures: readonly T[],
  day: string,
): T | null {
  let best: T | null = null;
  for (const structure of structures) {
    if (structure.effectiveFrom <= day && (!best || structure.effectiveFrom > best.effectiveFrom)) {
      best = structure;
    }
  }
  return best;
}

// ---------------------------------------------------------------------------------------------
// Task 6.16: rosters (HRM-03, HRM-13), attendance (HRM-04, INT-07), leave and holidays (HRM-05)

/** `HH:MM`, 24-hour. */
export const clockTimeSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, { error: "Use a time like 09:30" });

/** Minutes from midnight of `HH:MM` (or `HH:MM:SS`). */
export function minutesOf(time: string): number {
  const [hours, minutes] = time.split(":").map(Number) as [number, number];
  return hours * 60 + minutes;
}

/** A shift's length in minutes; an end at or before the start runs past midnight. */
export function shiftMinutes(start: string, end: string): number {
  const from = minutesOf(start);
  const to = minutesOf(end);
  return to > from ? to - from : to + 24 * 60 - from;
}

export const ROSTER_MAX_DAY_MINUTES = 10 * 60;
export const ROSTER_MAX_WEEK_MINUTES = 60 * 60;

export interface RosterDay {
  readonly workDate: string;
  readonly isDayOff: boolean;
  readonly minutes: number;
}

/**
 * HRM-13 for one employee's week (seven consecutive days from `weekStart`): at most 10 hours a
 * day and 60 a week, and at least one day off. Days missing from the roster count as off.
 */
export function rosterWeekProblems(
  weekStart: string,
  days: readonly RosterDay[],
): ("day_over_10h" | "week_over_60h" | "no_day_off")[] {
  const week = Array.from({ length: 7 }, (_, index) => addBusinessDays(weekStart, index));
  const byDate = new Map(days.map((day) => [day.workDate, day]));
  const problems: ("day_over_10h" | "week_over_60h" | "no_day_off")[] = [];
  let total = 0;
  let off = 0;
  for (const date of week) {
    const day = byDate.get(date);
    if (!day || day.isDayOff) {
      off += 1;
      continue;
    }
    if (day.minutes > ROSTER_MAX_DAY_MINUTES && !problems.includes("day_over_10h")) {
      problems.push("day_over_10h");
    }
    total += day.minutes;
  }
  if (total > ROSTER_MAX_WEEK_MINUTES) problems.push("week_over_60h");
  if (off === 0) problems.push("no_day_off");
  return problems;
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

/** Straight-line distance between two points in metres (haversine). */
export function distanceMeters(
  a: { readonly lat: number; readonly lng: number },
  b: { readonly lat: number; readonly lng: number },
): number {
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = radians(b.lat - a.lat);
  const dLng = radians(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(radians(a.lat)) * Math.cos(radians(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * 6_371_000 * Math.asin(Math.sqrt(h)));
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

/**
 * INT-07: a day's punches per person from a device export — the first punch is the clock-in,
 * the last (when later) the clock-out. Keys are `code|YYYY-MM-DD` in the business day.
 */
export function punchesToDays(
  punches: readonly { readonly code: string; readonly day: string; readonly time: string }[],
): Map<string, { code: string; day: string; first: string; last: string }> {
  const days = new Map<string, { code: string; day: string; first: string; last: string }>();
  for (const punch of punches) {
    const key = `${punch.code}|${punch.day}`;
    const entry = days.get(key);
    if (!entry)
      days.set(key, { code: punch.code, day: punch.day, first: punch.time, last: punch.time });
    else {
      if (punch.time < entry.first) entry.first = punch.time;
      if (punch.time > entry.last) entry.last = punch.time;
    }
  }
  return days;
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

/** HRM-05: leave days between two dates, holidays left out; a half day is 0.5. */
export function leaveDays(
  fromDate: string,
  toDate: string,
  holidays: ReadonlySet<string>,
  halfDay = false,
): number {
  if (halfDay) return holidays.has(fromDate) ? 0 : 0.5;
  let days = 0;
  for (let day = fromDate; day <= toDate; day = addBusinessDays(day, 1)) {
    if (!holidays.has(day)) days += 1;
  }
  return days;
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
