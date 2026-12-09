/**
 * Payroll (task 6.17): overtime (HRM-06), payroll runs and payslips (HRM-07), salary payment by
 * cash, bank file or MFS list (HRM-08), and the final settlement on separation (HRM-10).
 * Every amount is integer paisa; every share is computed here so the API and the screens agree.
 */
import { z } from "zod";

import {
  businessDateSchema,
  idSchema,
  listQuerySchema,
  nullableTextSchema,
  positivePaisaSchema,
  textSchema,
} from "./common";
import { yearMonthSchema } from "./finance";
import {
  PAYROLL_RUN_STATUSES,
  SALARY_PAYMENT_METHODS,
  SEPARATION_TYPES,
  type PayrollRunStatus,
  type SalaryPaymentMethod,
  type SeparationType,
} from "./hr";
import type { BranchRefDto, UserRefDto } from "./purchasing";
import {
  FINAL_SETTLEMENT_STATUSES,
  type PAY_DEDUCTION_CODES,
  type PAY_EARNING_CODES,
} from "../constants/payroll";
export {
  FINAL_SETTLEMENT_STATUSES,
  PAY_DEDUCTION_CODES,
  PAY_EARNING_CODES,
  addWorkingDays,
  completedServiceMonths,
  completedServiceYears,
  daysInclusive,
  isDeductionCode,
  isFriday,
  overtimePay,
  payTotals,
  periodBounds,
  periodOf,
  proratePaisa,
  serviceBenefit,
} from "../constants/payroll";

/** Days of basic wage per completed year that a separation earns (HRM-10). */
export interface ServiceBenefitDays {
  readonly resignationShort: number;
  readonly resignationLong: number;
  readonly termination: number;
  readonly retirement: number;
  readonly death: number;
  readonly dismissal: number;
}
export type PayEarningCode = (typeof PAY_EARNING_CODES)[number];
export type PayDeductionCode = (typeof PAY_DEDUCTION_CODES)[number];
export type PayLineCode = PayEarningCode | PayDeductionCode;

export interface PayLineDto {
  /** Always set by the API; adjustments are removed by it. */
  readonly id?: string;
  readonly code: PayLineCode;
  readonly label: string;
  readonly amountPaisa: number;
}

// Payroll runs ---------------------------------------------------------------------------------

export const createPayrollRunBodySchema = z.strictObject({
  id: idSchema,
  /** A month that has ended. */
  period: yearMonthSchema,
  /** One branch's staff, or null for every branch. */
  branchId: idSchema.nullable().default(null),
  /** Pay a festival bonus (one month's basic) in this run to those with the service for it. */
  festivalBonus: z.boolean().default(false),
});
export type CreatePayrollRunBody = z.input<typeof createPayrollRunBodySchema>;

export const payslipAdjustmentBodySchema = z.strictObject({
  kind: z.enum(["earning", "deduction"]),
  label: textSchema(80),
  amountPaisa: positivePaisaSchema,
});
export type PayslipAdjustmentBody = z.input<typeof payslipAdjustmentBodySchema>;

export const payrollPaymentBodySchema = z.strictObject({
  /** The payment batch; idempotent. */
  id: idSchema,
  method: z.enum(SALARY_PAYMENT_METHODS),
  /** Safe (cash), bank account (bank file) or wallet (MFS list) the money leaves from. */
  cashAccountId: idSchema,
  paidOn: businessDateSchema.optional(),
  /** Bank batch or MFS transaction reference. */
  reference: nullableTextSchema(80).default(null),
  /** Default: every unpaid payslip of the run paid by this method. */
  payslipIds: z.array(idSchema).min(1).max(5000).optional(),
});
export type PayrollPaymentBody = z.input<typeof payrollPaymentBodySchema>;

export const payrollFileQuerySchema = z.strictObject({
  method: z.enum(["bank", "mfs"]),
});

export const payrollRunListQuerySchema = listQuerySchema({
  sort: ["period", "createdAt"],
  defaultSort: "-period",
  filters: {
    branchId: idSchema.optional(),
    status: z.enum(PAYROLL_RUN_STATUSES).optional(),
    period: yearMonthSchema.optional(),
  },
});

export const payslipListQuerySchema = listQuerySchema({
  sort: ["period"],
  defaultSort: "-period",
  filters: {
    employeeId: idSchema.optional(),
    runId: idSchema.optional(),
    mine: z.enum(["true", "false"]).default("false"),
  },
});

export interface PayslipDto {
  readonly id: string;
  readonly runId: string;
  readonly period: string;
  readonly runStatus: PayrollRunStatus;
  readonly employee: {
    readonly id: string;
    readonly code: string;
    readonly name: string;
    readonly designation: string | null;
  };
  readonly branch: BranchRefDto;
  readonly workedDays: number;
  readonly absentDays: number;
  readonly overtimeMinutes: number;
  readonly lines: readonly PayLineDto[];
  readonly grossPaisa: number;
  readonly deductionsPaisa: number;
  readonly netPaisa: number;
  readonly paymentMethod: SalaryPaymentMethod;
  readonly paidAt: string | null;
  readonly paymentRef: string | null;
}

export interface PayrollRunDto {
  readonly id: string;
  readonly period: string;
  /** Null: every branch. */
  readonly branch: BranchRefDto | null;
  readonly status: PayrollRunStatus;
  readonly festivalBonus: boolean;
  readonly employeeCount: number;
  readonly paidCount: number;
  readonly grossPaisa: number;
  readonly deductionsPaisa: number;
  readonly netPaisa: number;
  /** Net still to pay, by method. */
  readonly unpaidByMethod: Readonly<Record<SalaryPaymentMethod, number>>;
  /** HRM-16: wages are due by this day. */
  readonly payByOn: string;
  readonly overdue: boolean;
  readonly journalEntryId: string | null;
  readonly createdAt: string;
  readonly createdBy: UserRefDto | null;
  readonly approvedAt: string | null;
  readonly approvedBy: UserRefDto | null;
  readonly paidAt: string | null;
  /** With `GET /payroll-runs/:id` only. */
  readonly payslips?: readonly PayslipDto[];
  /** Attendance still waiting for approval in the period (counted as worked). */
  readonly pendingAttendance?: number;
  /** Draft runs, with `GET /payroll-runs/:id`: staff in scope left out, and why. */
  readonly skipped?: readonly {
    readonly employee: { readonly id: string; readonly code: string; readonly name: string };
    readonly reason: "no_salary_structure" | "in_another_run";
  }[];
}

// Advances -------------------------------------------------------------------------------------

export const createAdvanceBodySchema = z.strictObject({
  id: idSchema,
  employeeId: idSchema,
  givenOn: businessDateSchema.optional(),
  amountPaisa: positivePaisaSchema,
  /** Recovered from each payroll run until repaid. */
  monthlyRecoveryPaisa: positivePaisaSchema,
  /** Safe, bank or wallet the money is paid from. */
  cashAccountId: idSchema,
  note: nullableTextSchema(300).default(null),
});
export type CreateAdvanceBody = z.input<typeof createAdvanceBodySchema>;

export const advanceListQuerySchema = listQuerySchema({
  sort: ["givenOn"],
  defaultSort: "-givenOn",
  filters: {
    employeeId: idSchema.optional(),
    branchId: idSchema.optional(),
    open: z.enum(["true", "false"]).optional(),
  },
});

export interface EmployeeAdvanceDto {
  readonly id: string;
  readonly employee: { readonly id: string; readonly code: string; readonly name: string };
  readonly givenOn: string;
  readonly amountPaisa: number;
  readonly recoveredPaisa: number;
  readonly outstandingPaisa: number;
  readonly monthlyRecoveryPaisa: number;
  readonly note: string | null;
  readonly journalEntryId: string | null;
  readonly createdAt: string;
  readonly createdBy: UserRefDto | null;
}
export type FinalSettlementStatus = (typeof FINAL_SETTLEMENT_STATUSES)[number];

export const createSettlementBodySchema = z.strictObject({
  id: idSchema,
  employeeId: idSchema,
  separationType: z.enum(SEPARATION_TYPES),
  /** The last day of service. */
  leftOn: businessDateSchema,
  /** Termination: days of basic paid in lieu of notice not given (Labour Act §26). */
  noticePayDays: z.int().min(0).max(120).default(0),
  /** Resignation: days of basic the worker owes for notice not served (Labour Act §27). */
  noticeShortfallDays: z.int().min(0).max(60).default(0),
  note: nullableTextSchema(500).default(null),
});
export type CreateSettlementBody = z.input<typeof createSettlementBodySchema>;

export const settlementPaymentBodySchema = z.strictObject({
  cashAccountId: idSchema,
  paidOn: businessDateSchema.optional(),
  reference: nullableTextSchema(80).default(null),
});
export type SettlementPaymentBody = z.input<typeof settlementPaymentBodySchema>;

export const settlementListQuerySchema = listQuerySchema({
  sort: ["leftOn", "createdAt"],
  defaultSort: "-leftOn",
  filters: {
    branchId: idSchema.optional(),
    status: z.enum(FINAL_SETTLEMENT_STATUSES).optional(),
  },
});

export interface FinalSettlementDto {
  readonly id: string;
  readonly employee: { readonly id: string; readonly code: string; readonly name: string };
  readonly branch: BranchRefDto;
  readonly separationType: SeparationType;
  readonly joinedOn: string;
  readonly leftOn: string;
  readonly serviceYears: number;
  readonly lines: readonly PayLineDto[];
  readonly grossPaisa: number;
  readonly deductionsPaisa: number;
  readonly netPaisa: number;
  readonly status: FinalSettlementStatus;
  /** HRM-16: final dues are due by this day. */
  readonly payByOn: string;
  readonly overdue: boolean;
  readonly note: string | null;
  readonly journalEntryId: string | null;
  readonly createdAt: string;
  readonly createdBy: UserRefDto | null;
  readonly approvedAt: string | null;
  readonly approvedBy: UserRefDto | null;
  readonly paidAt: string | null;
  readonly paymentRef: string | null;
}
