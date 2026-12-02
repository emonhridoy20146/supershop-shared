/**
 * Business dates (docs/07-business-rules.md §14, docs/02-architecture.md §7.6).
 *
 * A business date is the `Asia/Dhaka` calendar date of a transaction, written `YYYY-MM-DD`.
 * Bangladesh has kept UTC+06:00 all year since 2010 (daylight saving was used only in 2009),
 * so the conversion is a fixed offset. This keeps it identical in Node, browsers, Electron and
 * React Native without depending on each runtime's time-zone database.
 */

export const BUSINESS_TIME_ZONE = "Asia/Dhaka";
export const BUSINESS_UTC_OFFSET = "+06:00";

const OFFSET_MS = 6 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/** `YYYY-MM-DD` that is a real calendar date (no 30 February). */
export function isBusinessDate(value: string): boolean {
  const match = PATTERN.exec(value);
  if (!match) return false;
  const [, year, month, day] = match.map(Number) as [number, number, number, number];
  if (month < 1 || month > 12 || day < 1) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

function assertBusinessDate(value: string): void {
  if (!isBusinessDate(value)) throw new RangeError(`invalid business date: "${value}"`);
}

function toIsoDate(utcMidnight: Date): string {
  return utcMidnight.toISOString().slice(0, 10);
}

/** The Asia/Dhaka calendar date of an instant. */
export function businessDateOf(instant: Date): string {
  const time = instant.getTime();
  if (Number.isNaN(time)) throw new RangeError("invalid instant");
  return toIsoDate(new Date(time + OFFSET_MS));
}

/** The instant at which a business date starts (00:00 in Asia/Dhaka). */
export function businessDateStart(date: string): Date {
  assertBusinessDate(date);
  return new Date(Date.parse(`${date}T00:00:00.000Z`) - OFFSET_MS);
}

/** The instant at which the next business date starts: use as an exclusive upper bound. */
export function businessDateEnd(date: string): Date {
  return new Date(businessDateStart(date).getTime() + DAY_MS);
}

export function addBusinessDays(date: string, days: number): string {
  assertBusinessDate(date);
  if (!Number.isSafeInteger(days)) throw new RangeError("days must be an integer");
  return toIsoDate(new Date(Date.parse(`${date}T00:00:00.000Z`) + days * DAY_MS));
}

/** Whole days from `from` to `to` (negative when `to` is earlier). */
export function businessDaysBetween(from: string, to: string): number {
  assertBusinessDate(from);
  assertBusinessDate(to);
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

/** `YYMM` of a business date, as used in document numbers (`MN-C1-2612-000482`). */
export function yymmOf(date: string): string {
  assertBusinessDate(date);
  return `${date.slice(2, 4)}${date.slice(5, 7)}`;
}

/** The fiscal year starts on 1 July in Bangladesh (ORG-16); the business can change the month. */
export const DEFAULT_FISCAL_YEAR_START_MONTH = 7;

export interface FiscalYear {
  /** Calendar year in which the fiscal year starts (2026 for 1 Jul 2026 – 30 Jun 2027). */
  readonly startYear: number;
  /** First business date of the fiscal year. */
  readonly startsOn: string;
  /** Last business date of the fiscal year. */
  readonly endsOn: string;
  /**
   * Four digits used in document numbers: start and end year, two digits each (`2627`). The
   * second half is always 13 or more (start years from 2012), so a code is never a `YYMM`.
   */
  readonly code: string;
  /** For people: `FY 2026-27` (a fiscal year that is a calendar year: `FY 2026`). */
  readonly label: string;
}

/** The fiscal year a business date belongs to, for a fiscal year that starts on day 1 of `startMonth`. */
export function fiscalYearOf(
  date: string,
  startMonth: number = DEFAULT_FISCAL_YEAR_START_MONTH,
): FiscalYear {
  assertBusinessDate(date);
  if (!Number.isInteger(startMonth) || startMonth < 1 || startMonth > 12) {
    throw new RangeError(`fiscal year start month must be 1–12, got ${startMonth}`);
  }
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7));
  const startYear = month >= startMonth ? year : year - 1;
  const endYear = startMonth === 1 ? startYear : startYear + 1;
  const startsOn = `${String(startYear).padStart(4, "0")}-${String(startMonth).padStart(2, "0")}-01`;
  const next = `${String(startYear + 1).padStart(4, "0")}-${String(startMonth).padStart(2, "0")}-01`;
  const yy = (value: number) => String(value % 100).padStart(2, "0");
  return {
    startYear,
    startsOn,
    endsOn: addBusinessDays(next, -1),
    code: `${yy(startYear)}${yy(endYear)}`,
    label: startMonth === 1 ? `FY ${startYear}` : `FY ${startYear}-${yy(endYear)}`,
  };
}

/**
 * A business date `months` calendar months later; a day the target month lacks becomes its last
 * day (31 Jan + 1 month = 28/29 Feb). Used for warranty periods (CAT-15).
 */
export function addMonths(date: string, months: number): string {
  assertBusinessDate(date);
  if (!Number.isSafeInteger(months)) throw new RangeError("months must be an integer");
  const [year, month, day] = date.split("-").map(Number) as [number, number, number];
  const index = year * 12 + (month - 1) + months;
  const targetYear = Math.floor(index / 12);
  const targetMonth = index - targetYear * 12;
  const lastDay = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const pad = (value: number, size: number) => String(value).padStart(size, "0");
  return `${pad(targetYear, 4)}-${pad(targetMonth + 1, 2)}-${pad(Math.min(day, lastDay), 2)}`;
}
