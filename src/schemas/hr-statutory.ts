/**
 * HR statutory pay (task 6.E8, D-154): maternity leave and benefit (HRM-15) and income tax
 * withheld from salaries with its deposits (HRM-17).
 */
import { z } from "zod";
import { addBusinessDays } from "../dates";
import { addPaisa, divRoundHalfUp, paisa, percentOf, subtractPaisa, type Paisa } from "../money";
import {
  businessDateSchema,
  idSchema,
  listQuerySchema,
  nonNegativePaisaSchema,
  nullableTextSchema,
  textSchema,
} from "./common";
import type { UserRefDto } from "./purchasing";

// HRM-15: maternity ------------------------------------------------------------------------------

export const MATERNITY_STATUSES = ["planned", "on_leave", "completed", "cancelled"] as const;
export type MaternityStatus = (typeof MATERNITY_STATUSES)[number];

/**
 * Labour Act s. 48: the daily rate is the wages earned in the three months before the notice
 * divided by the days actually worked in them (half up).
 */
export function maternityDailyRate(wagesPaisa: number, daysWorked: number): Paisa {
  if (daysWorked <= 0) return paisa(0);
  return paisa(Number(divRoundHalfUp(BigInt(wagesPaisa), BigInt(daysWorked))));
}

/** The last day of a leave of `days` starting on `startsOn`. */
export function maternityEndsOn(startsOn: string, days: number): string {
  return addBusinessDays(startsOn, days - 1);
}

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

// HRM-17: income tax on salaries ----------------------------------------------------------------

export const SALARY_TAX_MODES = ["slab", "fixed", "none"] as const;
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

function smallest(...values: Paisa[]): Paisa {
  return values.reduce((low, value) => (value < low ? value : low));
}

/**
 * A year's tax on salary: income less the exempt share (capped), taxed in slabs above the nil
 * band (higher for women), less the investment rebate (the least of its three caps), never below
 * the minimum tax once income is above the nil band.
 */
export function salaryTax(input: {
  readonly annualIncomePaisa: number;
  readonly female: boolean;
  readonly investmentPaisa: number;
  readonly params: SalaryTaxParams;
}): SalaryTaxResult {
  const { params } = input;
  const income = paisa(input.annualIncomePaisa);
  const exempt = smallest(percentOf(income, params.exemptShareBp), paisa(params.exemptCapPaisa));
  const taxable = subtractPaisa(income, exempt);
  const nil = paisa(input.female ? params.thresholdWomenPaisa : params.thresholdPaisa);
  let remaining = taxable > nil ? subtractPaisa(taxable, nil) : paisa(0);
  let gross = paisa(0);
  for (const slab of params.slabs) {
    if (remaining <= 0) break;
    const width = paisa(slab.widthPaisa);
    const part = remaining < width ? remaining : width;
    gross = addPaisa(gross, percentOf(part, slab.rateBp));
    remaining = subtractPaisa(remaining, part);
  }
  if (remaining > 0) gross = addPaisa(gross, percentOf(remaining, params.topRateBp));
  const rebate =
    gross === 0
      ? paisa(0)
      : smallest(
          percentOf(taxable, params.rebateRateBp),
          percentOf(paisa(input.investmentPaisa), params.rebateInvestmentRateBp),
          paisa(params.rebateCapPaisa),
          gross,
        );
  let annual = subtractPaisa(gross, rebate);
  if (taxable > nil && annual < params.minimumTaxPaisa) annual = paisa(params.minimumTaxPaisa);
  return {
    annualIncomePaisa: income,
    exemptPaisa: exempt,
    taxableIncomePaisa: taxable,
    grossTaxPaisa: gross,
    rebatePaisa: rebate,
    annualTaxPaisa: annual,
    monthlyPaisa: paisa(Number(divRoundHalfUp(BigInt(annual), 12n))),
  };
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
