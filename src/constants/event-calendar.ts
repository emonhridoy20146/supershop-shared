/**
 * Zod-free constants of `schemas/event-calendar.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/event-calendar.ts` re-exports them.
 */
import { businessDaysBetween } from "../dates";
import { divRoundHalfUp } from "../money";
import type {
  EventOccurrence,
  ForecastEventRecurrence,
  ForecastEventRule,
} from "../schemas/event-calendar";

export const FORECAST_EVENT_RECURRENCES = ["once", "hijri", "yearly", "monthly", "dated"] as const;

export const FORECAST_EVENT_RECURRENCE_LABELS: Readonly<Record<ForecastEventRecurrence, string>> = {
  once: "Once, on set dates",
  hijri: "Every Hijri year",
  yearly: "Every year on the same date",
  monthly: "Every month",
  dated: "Every year, dates entered each year",
};

export const HIJRI_MONTH_NAMES = [
  "Muharram",
  "Safar",
  "Rabi al-Awwal",
  "Rabi al-Thani",
  "Jumada al-Awwal",
  "Jumada al-Thani",
  "Rajab",
  "Shaban",
  "Ramadan",
  "Shawwal",
  "Dhu al-Qadah",
  "Dhu al-Hijjah",
] as const;

/** What each recurrence needs; the others must be empty. */
const RULE_FIELDS: Readonly<Record<ForecastEventRecurrence, readonly (keyof ForecastEventRule)[]>> =
  {
    once: ["startsOn", "endsOn"],
    hijri: ["hijriMonth", "hijriDay", "lengthDays"],
    yearly: ["month", "dayOfMonth", "lengthDays"],
    monthly: ["dayOfMonth", "lengthDays"],
    dated: ["lengthDays"],
  };

const OPTIONAL_FIELDS = [
  "startsOn",
  "endsOn",
  "hijriMonth",
  "hijriDay",
  "month",
  "dayOfMonth",
  "lengthDays",
] as const satisfies readonly (keyof ForecastEventRule)[];

/** Problems with a rule, as `{ path, message }` (empty when it is complete). */
export function ruleProblems(rule: ForecastEventRule): { path: string; message: string }[] {
  const needed = new Set<string>(RULE_FIELDS[rule.recurrence]);
  const missing = [...needed]
    .filter((field) => rule[field as keyof ForecastEventRule] === null)
    .map((field) => ({ path: field, message: "Required for this kind of date" }));
  const extra = OPTIONAL_FIELDS.filter((field) => !needed.has(field) && rule[field] !== null).map(
    (field) => ({ path: field, message: "Leave empty for this kind of date" }),
  );
  const order =
    rule.recurrence === "once" && rule.startsOn && rule.endsOn && rule.endsOn < rule.startsOn
      ? [{ path: "endsOn", message: "The event ends before it starts" }]
      : [];
  const ramps = [
    ...(rule.rampUpDays === 0 && rule.rampUpBp !== 0
      ? [{ path: "rampUpBp", message: "Set the days of the build-up" }]
      : []),
    ...(rule.rampDownDays === 0 && rule.rampDownBp !== 0
      ? [{ path: "rampDownBp", message: "Set the days of the wind-down" }]
      : []),
  ];
  return [...missing, ...extra, ...order, ...ramps];
}

/**
 * The change in demand an occurrence makes on a day, in basis points: `upliftBp` on its days;
 * before it, rising in a straight line to `rampUpBp` on the day before; after it, falling from
 * `rampDownBp` the day after to nothing. 0 outside.
 */
export function upliftOnDay(
  rule: Pick<
    ForecastEventRule,
    "upliftBp" | "rampUpDays" | "rampUpBp" | "rampDownDays" | "rampDownBp"
  >,
  occurrence: Pick<EventOccurrence, "startsOn" | "endsOn">,
  day: string,
): number {
  if (day >= occurrence.startsOn && day <= occurrence.endsOn) return rule.upliftBp;
  const before = businessDaysBetween(day, occurrence.startsOn);
  if (before > 0 && before <= rule.rampUpDays) {
    return Number(
      divRoundHalfUp(
        BigInt(rule.rampUpBp) * BigInt(rule.rampUpDays - before + 1),
        BigInt(rule.rampUpDays),
      ),
    );
  }
  const after = businessDaysBetween(occurrence.endsOn, day);
  if (after > 0 && after <= rule.rampDownDays) {
    return Number(
      divRoundHalfUp(
        BigInt(rule.rampDownBp) * BigInt(rule.rampDownDays - after + 1),
        BigInt(rule.rampDownDays),
      ),
    );
  }
  return 0;
}

// ---------------------------------------------------------------------------------------------
// The standard Bangladesh calendar (planning defaults; every number can be changed)

export const STANDARD_FORECAST_EVENT_KEYS = [
  "ramadan",
  "eid_ul_fitr",
  "eid_ul_adha",
  "shab_e_barat",
  "durga_puja",
  "pohela_boishakh",
  "payday",
] as const;
