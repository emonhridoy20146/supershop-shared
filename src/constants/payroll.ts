/**
 * Zod-free constants of `schemas/payroll.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/payroll.ts` re-exports them.
 */
import { addBusinessDays, businessDaysBetween } from "../dates";
import { addPaisa, divRoundHalfUp, paisa, subtractPaisa, type Paisa } from "../money";
import type { SeparationType } from "../schemas/hr";
import type { ServiceBenefitDays } from "../schemas/payroll";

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

// Final settlement (HRM-10) --------------------------------------------------------------------

export const FINAL_SETTLEMENT_STATUSES = ["draft", "approved", "paid", "cancelled"] as const;
