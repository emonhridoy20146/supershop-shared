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
