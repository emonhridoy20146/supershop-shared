/**
 * Zod-free constants of `schemas/hr.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/hr.ts` re-exports them.
 */
import { addBusinessDays } from "../dates";
import { addPaisa, paisa, subtractPaisa, type Paisa } from "../money";
import type { RosterDay, SalaryComponent } from "../schemas/hr";

/** HRM-01 */
export const EMPLOYEE_STATUSES = ["active", "on_leave", "suspended", "separated"] as const;

export const EMPLOYEE_GENDERS = ["female", "male", "other"] as const;

/** HRM-02 */
export const SALARY_COMPONENTS = [
  "basic",
  "house_rent",
  "medical",
  "conveyance",
  "other",
  "deduction",
] as const;

/** HRM-04 */
export const ATTENDANCE_SOURCES = ["pos", "phone", "device", "manual"] as const;

export const ATTENDANCE_STATUSES = [
  "present",
  "late",
  "absent",
  "on_leave",
  "holiday",
  "pending",
] as const;

/** HRM-05 */
export const LEAVE_REQUEST_STATUSES = ["requested", "approved", "rejected", "cancelled"] as const;

/** HRM-07 */
export const PAYROLL_RUN_STATUSES = ["draft", "approved", "paid", "cancelled"] as const;

/** HRM-08 / HRM-18 */
export const SALARY_PAYMENT_METHODS = ["cash", "bank", "mfs"] as const;

/** HRM-10 */
export const SEPARATION_TYPES = [
  "resignation",
  "termination",
  "dismissal",
  "retirement",
  "death",
] as const;

/** HRM-19 */
export const HR_CASE_STATUSES = ["received", "investigating", "resolved", "dismissed"] as const;

/** Shows only the last four characters: `••••6789`. */
export function maskTail(value: string | null): string | null {
  if (value === null) return null;
  return value.length <= 4 ? "••••" : `••••${value.slice(-4)}`;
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

/** Minutes from midnight of `HH:MM` (or `HH:MM:SS`). */
export function minutesOf(time: string): number {
  const [hours, minutes] = time.split(":").map(Number) as [number, number];
  return hours * 60 + minutes;
}

/** A shift's length in minutes; an end at or before the start runs past midnight. */
export function shiftMinutes(start: string, end: string): number {
  const from = minutesOf(start);
  const to = minutesOf(end);
  return to > from ? to - from : to + 24 * 60 - from;
}

export const ROSTER_MAX_DAY_MINUTES = 10 * 60;

export const ROSTER_MAX_WEEK_MINUTES = 60 * 60;

/**
 * HRM-13 for one employee's week (seven consecutive days from `weekStart`): at most 10 hours a
 * day and 60 a week, and at least one day off. Days missing from the roster count as off.
 */
export function rosterWeekProblems(
  weekStart: string,
  days: readonly RosterDay[],
): ("day_over_10h" | "week_over_60h" | "no_day_off")[] {
  const week = Array.from({ length: 7 }, (_, index) => addBusinessDays(weekStart, index));
  const byDate = new Map(days.map((day) => [day.workDate, day]));
  const problems: ("day_over_10h" | "week_over_60h" | "no_day_off")[] = [];
  let total = 0;
  let off = 0;
  for (const date of week) {
    const day = byDate.get(date);
    if (!day || day.isDayOff) {
      off += 1;
      continue;
    }
    if (day.minutes > ROSTER_MAX_DAY_MINUTES && !problems.includes("day_over_10h")) {
      problems.push("day_over_10h");
    }
    total += day.minutes;
  }
  if (total > ROSTER_MAX_WEEK_MINUTES) problems.push("week_over_60h");
  if (off === 0) problems.push("no_day_off");
  return problems;
}

/** Straight-line distance between two points in metres (haversine). */
export function distanceMeters(
  a: { readonly lat: number; readonly lng: number },
  b: { readonly lat: number; readonly lng: number },
): number {
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = radians(b.lat - a.lat);
  const dLng = radians(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(radians(a.lat)) * Math.cos(radians(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * 6_371_000 * Math.asin(Math.sqrt(h)));
}

/**
 * INT-07: a day's punches per person from a device export — the first punch is the clock-in,
 * the last (when later) the clock-out. Keys are `code|YYYY-MM-DD` in the business day.
 */
export function punchesToDays(
  punches: readonly { readonly code: string; readonly day: string; readonly time: string }[],
): Map<string, { code: string; day: string; first: string; last: string }> {
  const days = new Map<string, { code: string; day: string; first: string; last: string }>();
  for (const punch of punches) {
    const key = `${punch.code}|${punch.day}`;
    const entry = days.get(key);
    if (!entry)
      days.set(key, { code: punch.code, day: punch.day, first: punch.time, last: punch.time });
    else {
      if (punch.time < entry.first) entry.first = punch.time;
      if (punch.time > entry.last) entry.last = punch.time;
    }
  }
  return days;
}

/** HRM-05: leave days between two dates, holidays left out; a half day is 0.5. */
export function leaveDays(
  fromDate: string,
  toDate: string,
  holidays: ReadonlySet<string>,
  halfDay = false,
): number {
  if (halfDay) return holidays.has(fromDate) ? 0 : 0.5;
  let days = 0;
  for (let day = fromDate; day <= toDate; day = addBusinessDays(day, 1)) {
    if (!holidays.has(day)) days += 1;
  }
  return days;
}
