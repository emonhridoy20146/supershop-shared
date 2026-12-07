/**
 * Payroll (task 6.17): overtime (HRM-06), payroll runs and payslips (HRM-07), salary payment by
 * cash, bank file or MFS list (HRM-08), and the final settlement on separation (HRM-10).
 * Every amount is integer paisa; every share is computed here so the API and the screens agree.
 */
import { z } from "zod";
import { addBusinessDays, businessDaysBetween } from "../dates";
import { addPaisa, divRoundHalfUp, paisa, subtractPaisa, type Paisa } from "../money";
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

// Calculations ---------------------------------------------------------------------------------

/** First and last day of a `YYYY-MM` period and its number of days. */
export function periodBounds(period: string): { from: string; to: string; days: number } {
  const year = Number(period.slice(0, 4));
  const month = Number(period.slice(5, 7));
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return { from: `${period}-01`, to: `${period}-${String(days).padStart(2, "0")}`, days };
}

/** The `YYYY-MM` of a business date. */
export function periodOf(date: string): string {
  return date.slice(0, 7);
}

/** Whether a business date is a Friday, the weekly holiday. */
export function isFriday(date: string): boolean {
  return new Date(`${date}T00:00:00Z`).getUTCDay() === 5;
}

/**
 * HRM-16: the day `count` working days after `date` — Fridays and the given holidays are not
 * working days.
 */
export function addWorkingDays(date: string, count: number, holidays: ReadonlySet<string>): string {
  let day = date;
  let left = count;
  while (left > 0) {
    day = addBusinessDays(day, 1);
    if (!isFriday(day) && !holidays.has(day)) left -= 1;
  }
  return day;
}

/** `amount × numerator ÷ denominator`, rounded half-up. */
export function proratePaisa(amount: Paisa, numerator: number, denominator: number): Paisa {
  if (!Number.isSafeInteger(numerator) || !Number.isSafeInteger(denominator) || denominator <= 0) {
    throw new RangeError("prorate needs whole numbers and a positive denominator");
  }
  return paisa(Number(divRoundHalfUp(BigInt(amount) * BigInt(numerator), BigInt(denominator))));
}

/**
 * HRM-06: overtime pay. The ordinary hourly rate is the monthly basic over the normal hours of a
 * month (weekly hours × 52 ÷ 12, i.e. 208 at 48 a week); overtime is paid at `rateBp` of it
 * (20,000 bp = double, Labour Act §108).
 */
export function overtimePay(input: {
  readonly basicPaisa: Paisa;
  readonly overtimeMinutes: number;
  readonly rateBp: number;
  readonly weeklyHours: number;
}): Paisa {
  if (input.overtimeMinutes <= 0) return paisa(0);
  const numerator =
    BigInt(input.basicPaisa) * BigInt(input.overtimeMinutes) * BigInt(input.rateBp) * 12n;
  const denominator = BigInt(input.weeklyHours) * 52n * 60n * 10_000n;
  return paisa(Number(divRoundHalfUp(numerator, denominator)));
}

/** Whole years of service from joining to the last day (a part year does not count). */
export function completedServiceYears(joinedOn: string, leftOn: string): number {
  const [jy, jm, jd] = joinedOn.split("-").map(Number) as [number, number, number];
  const [ly, lm, ld] = leftOn.split("-").map(Number) as [number, number, number];
  let years = ly - jy;
  if (lm < jm || (lm === jm && ld < jd)) years -= 1;
  return Math.max(0, years);
}

/** Whole months of service from joining to a day. */
export function completedServiceMonths(joinedOn: string, onDate: string): number {
  const [jy, jm, jd] = joinedOn.split("-").map(Number) as [number, number, number];
  const [ly, lm, ld] = onDate.split("-").map(Number) as [number, number, number];
  let months = (ly - jy) * 12 + (lm - jm);
  if (ld < jd) months -= 1;
  return Math.max(0, months);
}

/** Days of basic wage per completed year that a separation earns (HRM-10). */
export interface ServiceBenefitDays {
  readonly resignationShort: number;
  readonly resignationLong: number;
  readonly termination: number;
  readonly retirement: number;
  readonly death: number;
  readonly dismissal: number;
}

/**
 * HRM-10 service benefit: days of basic per completed year by the kind of separation, with one
 * day's basic = monthly basic ÷ 30. Resignation earns nothing under 5 years, the short rate from 5
 * and the long rate from 10; dismissal needs at least one year.
 */
export function serviceBenefit(input: {
  readonly separationType: SeparationType;
  readonly basicPaisa: Paisa;
  readonly years: number;
  readonly days: ServiceBenefitDays;
}): { daysPerYear: number; amountPaisa: Paisa } {
  const { years, days } = input;
  let perYear = 0;
  switch (input.separationType) {
    case "resignation":
      perYear = years >= 10 ? days.resignationLong : years >= 5 ? days.resignationShort : 0;
      break;
    case "termination":
      perYear = days.termination;
      break;
    case "retirement":
      perYear = days.retirement;
      break;
    case "death":
      perYear = days.death;
      break;
    case "dismissal":
      perYear = years >= 1 ? days.dismissal : 0;
      break;
  }
  if (perYear === 0 || years === 0) return { daysPerYear: perYear, amountPaisa: paisa(0) };
  return {
    daysPerYear: perYear,
    amountPaisa: proratePaisa(input.basicPaisa, perYear * years, 30),
  };
}

/** Days from one business date to another, counting both. */
export function daysInclusive(from: string, to: string): number {
  return businessDaysBetween(from, to) + 1;
}

// Payslip lines --------------------------------------------------------------------------------

/**
 * Earnings (absence and unpaid leave are negative earnings: they reduce gross) and deductions
 * (stored negative) of a payslip or a final settlement.
 */
export const PAY_EARNING_CODES = [
  "basic",
  "house_rent",
  "medical",
  "conveyance",
  "other",
  "overtime",
  "festival_bonus",
  "absence",
  "unpaid_leave",
  "unpaid_salary",
  "leave_encashment",
  "service_benefit",
  "notice_pay",
  "adjustment_earning",
  "maternity_leave",
  "maternity_benefit",
  /** HRM-09 (D-178): commission and incentive earnings of the month. */
  "commission",
] as const;
export const PAY_DEDUCTION_CODES = [
  "deduction",
  "advance",
  "notice_shortfall",
  "adjustment_deduction",
  "income_tax",
] as const;
export type PayEarningCode = (typeof PAY_EARNING_CODES)[number];
export type PayDeductionCode = (typeof PAY_DEDUCTION_CODES)[number];
export type PayLineCode = PayEarningCode | PayDeductionCode;

export function isDeductionCode(code: string): boolean {
  return (PAY_DEDUCTION_CODES as readonly string[]).includes(code);
}

/** Gross (earnings), deductions (a positive figure) and net of a set of pay lines. */
export function payTotals(
  lines: readonly { readonly code: string; readonly amountPaisa: number }[],
): { grossPaisa: Paisa; deductionsPaisa: Paisa; netPaisa: Paisa } {
  const gross = addPaisa(
    paisa(0),
    ...lines.filter((line) => !isDeductionCode(line.code)).map((line) => paisa(line.amountPaisa)),
  );
  const deductions = subtractPaisa(
    paisa(0),
    addPaisa(
      paisa(0),
      ...lines.filter((line) => isDeductionCode(line.code)).map((line) => paisa(line.amountPaisa)),
    ),
  );
  return {
    grossPaisa: gross,
    deductionsPaisa: deductions,
    netPaisa: subtractPaisa(gross, deductions),
  };
}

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

// Final settlement (HRM-10) --------------------------------------------------------------------

export const FINAL_SETTLEMENT_STATUSES = ["draft", "approved", "paid", "cancelled"] as const;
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
