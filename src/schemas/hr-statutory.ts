/**
 * HR statutory pay (task 6.E8, D-154): maternity leave and benefit (HRM-15) and income tax
 * withheld from salaries with its deposits (HRM-17).
 */
import { z } from "zod";

import { paisa } from "../money";
import {
  businessDateSchema,
  idSchema,
  listQuerySchema,
  nonNegativePaisaSchema,
  nullableTextSchema,
  textSchema,
} from "./common";
import type { UserRefDto } from "./purchasing";
import { MATERNITY_STATUSES, SALARY_TAX_MODES } from "../constants/hr-statutory";
export {
  MATERNITY_STATUSES,
  SALARY_TAX_MODES,
  maternityDailyRate,
  maternityEndsOn,
  salaryTax,
} from "../constants/hr-statutory";
export type MaternityStatus = (typeof MATERNITY_STATUSES)[number];

export const createMaternityLeaveBodySchema = z.strictObject({
  id: idSchema,
  employeeId: idSchema,
  /** The day the notice was given (the three months before it set the rate). */
  noticeOn: businessDateSchema,
  expectedDeliveryOn: businessDateSchema,
  /** First day of leave; up to 8 weeks before the expected delivery. */
  startsOn: businessDateSchema,
  livingChildren: z.int().min(0).max(20),
  note: nullableTextSchema(500).default(null),
});

export const recordDeliveryBodySchema = z.strictObject({ deliveredOn: businessDateSchema });

export const maternityListQuerySchema = listQuerySchema({
  sort: ["startsOn"],
  defaultSort: "-startsOn",
  filters: {
    employeeId: idSchema.optional(),
    branchId: idSchema.optional(),
    status: z.enum(MATERNITY_STATUSES).optional(),
  },
});

export interface MaternityLeaveDto {
  readonly id: string;
  readonly employee: { readonly id: string; readonly code: string; readonly name: string };
  readonly noticeOn: string;
  readonly expectedDeliveryOn: string;
  readonly deliveredOn: string | null;
  readonly startsOn: string;
  readonly endsOn: string;
  readonly days: number;
  readonly livingChildren: number;
  /** Paid benefit (service and children rules); without it the leave is unpaid. */
  readonly benefitEligible: boolean;
  readonly ineligibleReason: "service_too_short" | "living_children" | null;
  readonly basis: {
    readonly wagesPaisa: number;
    readonly daysWorked: number;
    readonly months: readonly string[];
  };
  readonly dailyRatePaisa: number;
  readonly benefitPaisa: number;
  readonly status: MaternityStatus;
  readonly note: string | null;
  readonly createdAt: string;
  readonly createdBy: UserRefDto | null;
}
export type SalaryTaxMode = (typeof SALARY_TAX_MODES)[number];

export const salaryTaxProfileBodySchema = z
  .strictObject({
    /** `slab`: worked out from the rates; `fixed`: the amount the employee's return sets; `none`. */
    mode: z.enum(SALARY_TAX_MODES),
    fixedMonthlyPaisa: nonNegativePaisaSchema.nullable().default(null),
    /** The year's eligible investment the employee declared (for the rebate). */
    investmentPaisa: nonNegativePaisaSchema.default(paisa(0)),
  })
  .refine((body) => body.mode !== "fixed" || body.fixedMonthlyPaisa !== null, {
    error: "Give the monthly amount",
    path: ["fixedMonthlyPaisa"],
  });

export interface SalaryTaxProfileDto {
  readonly employeeId: string;
  readonly mode: SalaryTaxMode;
  readonly fixedMonthlyPaisa: number | null;
  readonly investmentPaisa: number;
  /** This year's estimate at the salary in force today (slab mode). */
  readonly estimate: SalaryTaxResult | null;
}

export interface SalaryTaxParams {
  readonly exemptShareBp: number;
  readonly exemptCapPaisa: number;
  readonly thresholdPaisa: number;
  readonly thresholdWomenPaisa: number;
  readonly slabs: readonly { readonly widthPaisa: number; readonly rateBp: number }[];
  readonly topRateBp: number;
  readonly rebateRateBp: number;
  readonly rebateInvestmentRateBp: number;
  readonly rebateCapPaisa: number;
  readonly minimumTaxPaisa: number;
}

export interface SalaryTaxResult {
  readonly annualIncomePaisa: number;
  readonly exemptPaisa: number;
  readonly taxableIncomePaisa: number;
  readonly grossTaxPaisa: number;
  readonly rebatePaisa: number;
  readonly annualTaxPaisa: number;
  /** One twelfth, half up: what each month's payroll withholds. */
  readonly monthlyPaisa: number;
}

export const depositSalaryTaxBodySchema = z.strictObject({
  id: idSchema,
  /** The month whose withholding is deposited (`YYYY-MM`). */
  period: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, { error: "Use YYYY-MM" }),
  cashAccountId: idSchema,
  challanNo: textSchema(60),
  depositedOn: businessDateSchema,
});

export const salaryTaxQuerySchema = z.strictObject({
  fiscalYearStart: z.coerce.number().int().min(2000).max(2200),
});

export interface SalaryTaxMonthDto {
  readonly period: string;
  readonly withheldPaisa: number;
  readonly employees: number;
  /** By the 15th of the next month. */
  readonly dueOn: string;
  readonly deposit: {
    readonly id: string;
    readonly challanNo: string;
    readonly depositedOn: string;
    readonly amountPaisa: number;
  } | null;
  readonly overdue: boolean;
}

export interface SalaryTaxCertificateDto {
  readonly employee: {
    readonly id: string;
    readonly code: string;
    readonly name: string;
    readonly tin: string | null;
  };
  readonly fiscalYearStart: number;
  readonly months: readonly {
    readonly period: string;
    readonly grossPaisa: number;
    readonly taxPaisa: number;
    readonly challanNo: string | null;
    readonly depositedOn: string | null;
  }[];
  readonly totalGrossPaisa: number;
  readonly totalTaxPaisa: number;
}
