/**
 * People and payroll (HRM-01…19, phase 6): the stored values of the phase-6 HR tables.
 * Request and response schemas come with tasks 6.15–6.17. Stored values: add, never rename.
 */
import { z } from "zod";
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
import { emailSchema } from "./users";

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
