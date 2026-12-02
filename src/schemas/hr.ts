/**
 * People and payroll (HRM-01…19, phase 6): the stored values of the phase-6 HR tables.
 * Request and response schemas come with tasks 6.15–6.17. Stored values: add, never rename.
 */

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
