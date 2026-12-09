/**
 * Zod-free constants of `schemas/hr-statutory.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/hr-statutory.ts` re-exports them.
 */
import { addBusinessDays } from "../dates";
import { addPaisa, divRoundHalfUp, paisa, percentOf, subtractPaisa, type Paisa } from "../money";
import type { SalaryTaxParams, SalaryTaxResult } from "../schemas/hr-statutory";

// HRM-15: maternity ------------------------------------------------------------------------------

export const MATERNITY_STATUSES = ["planned", "on_leave", "completed", "cancelled"] as const;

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

// HRM-17: income tax on salaries ----------------------------------------------------------------

export const SALARY_TAX_MODES = ["slab", "fixed", "none"] as const;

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
