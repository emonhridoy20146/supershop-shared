/**
 * BIZ-11, BIZ-12 (task 7.E16, D-214): the demand event calendar. Events recur on Hijri dates
 * (Ramadan, both Eids, Shab-e-Barat), on a Gregorian date every year (Pohela Boishakh), every
 * month (payday), or on dates entered each year (Durga Puja follows the Hindu lunisolar
 * calendar). Hijri dates are computed with the tabular Islamic calendar shifted by
 * `inventory.forecasting.hijriAdjustDays`, then replaced by the dates confirmed after the moon
 * sighting. Each event lifts demand over its days and ramps up before and down after.
 */
import { z } from "zod";
import { divRoundHalfUp } from "../money";
import { addBusinessDays, businessDaysBetween } from "../dates";
import { businessDateSchema, idSchema, nullableTextSchema } from "./common";

export const FORECAST_EVENT_RECURRENCES = ["once", "hijri", "yearly", "monthly", "dated"] as const;
export type ForecastEventRecurrence = (typeof FORECAST_EVENT_RECURRENCES)[number];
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

// ---------------------------------------------------------------------------------------------
// The tabular (arithmetic) Islamic calendar, in whole days. Day numbers are Julian Day Numbers.

/** JDN of 1 Muharram AH 1 in the civil tabular calendar (16 July 622, Julian). */
const HIJRI_EPOCH = 1_948_439;
/** JDN of 1970-01-01. */
const UNIX_EPOCH_JDN = 2_440_588;
const UNIX_EPOCH_DATE = "1970-01-01";
const DAYS_PER_COMMON_YEAR = 354;
/** 11 leap days every 30 years: year y is leap when (14 + 11y) mod 30 < 11. */
const CYCLE_YEARS = 30;
const CYCLE_LEAP_DAYS = 11;
const LEAP_OFFSET = 3;
const CYCLE_DAYS = 10_631;
const YEAR_ROUNDING = 10_646;
/** Months alternate 30 and 29 days: month m starts ceil(29.5 × (m − 1)) days into the year. */
const MONTH_HALF_DAYS = 59;
const MONTHS = 12;
/** 29.5-day months are counted in half days. */
const HALVES = 2;
const LAST_MONTH_DAYS = 30;

const jdnOf = (date: string): number => UNIX_EPOCH_JDN + businessDaysBetween(UNIX_EPOCH_DATE, date);
const dateOfJdn = (jdn: number): string => addBusinessDays(UNIX_EPOCH_DATE, jdn - UNIX_EPOCH_JDN);

export interface HijriDate {
  readonly year: number;
  readonly month: number;
  readonly day: number;
}

function hijriJdn(year: number, month: number, day: number): number {
  const monthStart = Math.floor((MONTH_HALF_DAYS * (month - 1) + 1) / HALVES);
  const leapDays = Math.floor((LEAP_OFFSET + CYCLE_LEAP_DAYS * year) / CYCLE_YEARS);
  return day + monthStart + (year - 1) * DAYS_PER_COMMON_YEAR + leapDays + HIJRI_EPOCH;
}

/** The Gregorian date of a tabular Hijri date. */
export function hijriToGregorian(date: HijriDate): string {
  return dateOfJdn(hijriJdn(date.year, date.month, date.day));
}

/** The tabular Hijri date of a Gregorian date. */
export function gregorianToHijri(date: string): HijriDate {
  const jdn = jdnOf(date);
  const year = Math.floor((CYCLE_YEARS * (jdn - HIJRI_EPOCH - 1) + YEAR_ROUNDING) / CYCLE_DAYS);
  const intoYear = jdn - hijriJdn(year, 1, 1);
  const month = Math.min(MONTHS, Math.floor((HALVES * intoYear) / MONTH_HALF_DAYS) + 1);
  return { year, month, day: jdn - hijriJdn(year, month, 1) + 1 };
}

/** Days in a tabular Hijri month (29 or 30; Dhu al-Hijjah has 30 in leap years). */
export function hijriMonthDays(year: number, month: number): number {
  return month === MONTHS
    ? hijriJdn(year + 1, 1, 1) - hijriJdn(year, MONTHS, 1)
    : hijriJdn(year, month + 1, 1) - hijriJdn(year, month, 1);
}

// ---------------------------------------------------------------------------------------------
// Event rules and occurrences

const MAX_RAMP_DAYS = 30;
const MAX_LENGTH_DAYS = 60;
const MIN_UPLIFT_BP = -9000;
const MAX_UPLIFT_BP = 50_000;
const MAX_DAY_OF_MONTH = 31;

export const forecastUpliftSchema = z.int().min(MIN_UPLIFT_BP).max(MAX_UPLIFT_BP);

/** How an event recurs (all fields; the recurrence says which apply). */
export interface ForecastEventRule {
  readonly recurrence: ForecastEventRecurrence;
  /** `once`: the dates. */
  readonly startsOn: string | null;
  readonly endsOn: string | null;
  /** `hijri`: the first day. */
  readonly hijriMonth: number | null;
  readonly hijriDay: number | null;
  /** `yearly`: month and day; `monthly`: day (a later day than the month has means its last). */
  readonly month: number | null;
  readonly dayOfMonth: number | null;
  /** Days the event lasts, for every recurrence but `once`. */
  readonly lengthDays: number | null;
  readonly upliftBp: number;
  readonly rampUpDays: number;
  readonly rampUpBp: number;
  readonly rampDownDays: number;
  readonly rampDownBp: number;
}

export const forecastEventRuleShape = {
  recurrence: z.enum(FORECAST_EVENT_RECURRENCES),
  startsOn: businessDateSchema.nullable(),
  endsOn: businessDateSchema.nullable(),
  hijriMonth: z.int().min(1).max(MONTHS).nullable(),
  hijriDay: z.int().min(1).max(LAST_MONTH_DAYS).nullable(),
  month: z.int().min(1).max(MONTHS).nullable(),
  dayOfMonth: z.int().min(1).max(MAX_DAY_OF_MONTH).nullable(),
  lengthDays: z.int().min(1).max(MAX_LENGTH_DAYS).nullable(),
  /** Days before the event that demand builds up (0–30), peaking the day before at `rampUpBp`. */
  rampUpDays: z.int().min(0).max(MAX_RAMP_DAYS),
  rampUpBp: forecastUpliftSchema,
  /** Days after the event that demand takes to settle (0–30), from `rampDownBp` the day after. */
  rampDownDays: z.int().min(0).max(MAX_RAMP_DAYS),
  rampDownBp: forecastUpliftSchema,
};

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

export interface EventOccurrence {
  /** The cycle it belongs to: "once", a Hijri year "1447", a year "2026", a month "2026-12". */
  readonly cycle: string;
  readonly startsOn: string;
  readonly endsOn: string;
  /** computed from the rule, or confirmed (entered dates, e.g. after the moon sighting). */
  readonly source: "computed" | "confirmed";
}

export interface ConfirmedDates {
  readonly cycle: string;
  readonly startsOn: string;
  readonly endsOn: string;
}

const YEAR_LENGTH = 4;
const MONTH_KEY_LENGTH = 7;

const yearOf = (date: string) => Number(date.slice(0, YEAR_LENGTH));
const DAY_DIGITS = 2;
const pad = (value: number) => String(value).padStart(DAY_DIGITS, "0");

function lastDayOf(year: number, month: number): number {
  const next =
    month === MONTHS ? `${String(year + 1)}-01-01` : `${String(year)}-${pad(month + 1)}-01`;
  return Number(addBusinessDays(next, -1).slice(-DAY_DIGITS));
}

function dayIn(year: number, month: number, day: number): string {
  return `${String(year)}-${pad(month)}-${pad(Math.min(day, lastDayOf(year, month)))}`;
}

function range(from: number, to: number): number[] {
  return to < from ? [] : Array.from({ length: to - from + 1 }, (_, index) => from + index);
}

function computed(rule: ForecastEventRule, from: string, to: string, hijriAdjustDays: number) {
  const length = rule.lengthDays ?? 1;
  const span = (cycle: string, startsOn: string) => ({
    cycle,
    startsOn,
    endsOn: addBusinessDays(startsOn, length - 1),
  });
  const years = range(yearOf(from) - 1, yearOf(to) + 1);
  if (rule.recurrence === "hijri") {
    const hijriYears = range(gregorianToHijri(from).year - 1, gregorianToHijri(to).year + 1);
    return hijriYears.map((year) =>
      span(
        String(year),
        addBusinessDays(
          hijriToGregorian({ year, month: rule.hijriMonth ?? 1, day: rule.hijriDay ?? 1 }),
          hijriAdjustDays,
        ),
      ),
    );
  }
  if (rule.recurrence === "yearly") {
    return years.map((year) =>
      span(String(year), dayIn(year, rule.month ?? 1, rule.dayOfMonth ?? 1)),
    );
  }
  if (rule.recurrence === "monthly") {
    return years.flatMap((year) =>
      range(1, MONTHS).map((month) =>
        span(
          dayIn(year, month, 1).slice(0, MONTH_KEY_LENGTH),
          dayIn(year, month, rule.dayOfMonth ?? 1),
        ),
      ),
    );
  }
  if (rule.recurrence === "once" && rule.startsOn && rule.endsOn) {
    return [{ cycle: "once", startsOn: rule.startsOn, endsOn: rule.endsOn }];
  }
  return [];
}

/**
 * The occurrences whose days, ramps included, touch `from`…`to`. Confirmed dates replace the
 * computed ones of their cycle; a `dated` event has only confirmed dates.
 */
export function occurrencesBetween(
  rule: ForecastEventRule,
  from: string,
  to: string,
  confirmed: readonly ConfirmedDates[],
  hijriAdjustDays: number,
): EventOccurrence[] {
  const byCycle = new Map(confirmed.map((dates) => [dates.cycle, dates]));
  const fromComputed = computed(rule, from, to, hijriAdjustDays).map((occurrence) => {
    const fixed = byCycle.get(occurrence.cycle);
    return fixed
      ? { ...fixed, source: "confirmed" as const }
      : { ...occurrence, source: "computed" as const };
  });
  const seen = new Set(fromComputed.map((occurrence) => occurrence.cycle));
  const onlyConfirmed = confirmed
    .filter((dates) => !seen.has(dates.cycle))
    .map((dates) => ({ ...dates, source: "confirmed" as const }));
  return [...fromComputed, ...onlyConfirmed]
    .filter(
      (occurrence) =>
        addBusinessDays(occurrence.startsOn, -rule.rampUpDays) <= to &&
        addBusinessDays(occurrence.endsOn, rule.rampDownDays) >= from,
    )
    .sort((a, b) => (a.startsOn < b.startsOn ? -1 : 1));
}

/** Years in `from`…`to` a `dated` event has no dates for yet (to be entered). */
export function missingCycles(
  rule: ForecastEventRule,
  from: string,
  to: string,
  confirmed: readonly ConfirmedDates[],
): string[] {
  if (rule.recurrence !== "dated") return [];
  const have = new Set(confirmed.map((dates) => dates.cycle));
  return range(yearOf(from), yearOf(to))
    .map(String)
    .filter((year) => !have.has(year));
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
export type StandardForecastEventKey = (typeof STANDARD_FORECAST_EVENT_KEYS)[number];

type StandardEvent = Omit<ForecastEventRule, "startsOn" | "endsOn"> & {
  readonly name: string;
  readonly kind: "festival" | "holiday" | "other";
  readonly note: string;
};

const NONE = { hijriMonth: null, hijriDay: null, month: null, dayOfMonth: null } as const;
const NO_RAMP_DOWN = { rampDownDays: 0, rampDownBp: 0 } as const;
const SHABAN = 8;
const RAMADAN = 9;
const SHAWWAL = 10;
const DHU_AL_HIJJAH = 12;
const BAISAKH_DAY = 14;
const APRIL = 4;

/*
 * Planning defaults of the standard calendar: days, and changes in demand in basis points
 * (+2500 = 25 % more). Every value is editable once the event is added.
 */
const RAMADAN_DAYS = 29;
const RAMADAN_BP = 2500;
const RAMADAN_BUILD_DAYS = 7;
const RAMADAN_BUILD_BP = 2000;
const EID_DAYS = 3;
const EID_FITR_BP = -3000;
const EID_FITR_BUILD_DAYS = 10;
const EID_FITR_BUILD_BP = 6000;
const EID_SETTLE_DAYS = 3;
const EID_FITR_SETTLE_BP = -2000;
const EID_ADHA_DAY = 10;
const EID_ADHA_BP = -2000;
const EID_ADHA_BUILD_DAYS = 10;
const EID_ADHA_BUILD_BP = 4000;
const EID_ADHA_SETTLE_BP = -1500;
const SHAB_E_BARAT_DAY = 14;
const SHAB_E_BARAT_BP = 3000;
const SHAB_E_BARAT_BUILD_DAYS = 2;
const SHAB_E_BARAT_BUILD_BP = 1500;
const PUJA_DAYS = 5;
const PUJA_BP = 3000;
const PUJA_BUILD_DAYS = 7;
const PUJA_BUILD_BP = 2000;
const BOISHAKH_BP = 4000;
const BOISHAKH_BUILD_DAYS = 3;
const BOISHAKH_BUILD_BP = 2000;
const PAYDAY_DAYS = 7;
const PAYDAY_BP = 1500;

export const STANDARD_FORECAST_EVENTS: Readonly<Record<StandardForecastEventKey, StandardEvent>> = {
  ramadan: {
    ...NONE,
    name: "Ramadan",
    kind: "festival",
    recurrence: "hijri",
    hijriMonth: RAMADAN,
    hijriDay: 1,
    lengthDays: RAMADAN_DAYS,
    upliftBp: RAMADAN_BP,
    rampUpDays: RAMADAN_BUILD_DAYS,
    rampUpBp: RAMADAN_BUILD_BP,
    ...NO_RAMP_DOWN,
    note: "Iftar items, dates, oil, lentils and sugar sell more all month; stocking up the week before.",
  },
  eid_ul_fitr: {
    ...NONE,
    name: "Eid-ul-Fitr",
    kind: "festival",
    recurrence: "hijri",
    hijriMonth: SHAWWAL,
    hijriDay: 1,
    lengthDays: EID_DAYS,
    upliftBp: EID_FITR_BP,
    rampUpDays: EID_FITR_BUILD_DAYS,
    rampUpBp: EID_FITR_BUILD_BP,
    rampDownDays: EID_SETTLE_DAYS,
    rampDownBp: EID_FITR_SETTLE_BP,
    note: "Shopping peaks in the last days of Ramadan; quiet on Eid days while people travel home.",
  },
  eid_ul_adha: {
    ...NONE,
    name: "Eid-ul-Adha",
    kind: "festival",
    recurrence: "hijri",
    hijriMonth: DHU_AL_HIJJAH,
    hijriDay: EID_ADHA_DAY,
    lengthDays: EID_DAYS,
    upliftBp: EID_ADHA_BP,
    rampUpDays: EID_ADHA_BUILD_DAYS,
    rampUpBp: EID_ADHA_BUILD_BP,
    rampDownDays: EID_SETTLE_DAYS,
    rampDownBp: EID_ADHA_SETTLE_BP,
    note: "Spices, onions and cooking oil before the sacrifice; quiet on Eid days.",
  },
  shab_e_barat: {
    ...NONE,
    name: "Shab-e-Barat",
    kind: "festival",
    recurrence: "hijri",
    hijriMonth: SHABAN,
    hijriDay: SHAB_E_BARAT_DAY,
    lengthDays: 1,
    upliftBp: SHAB_E_BARAT_BP,
    rampUpDays: SHAB_E_BARAT_BUILD_DAYS,
    rampUpBp: SHAB_E_BARAT_BUILD_BP,
    ...NO_RAMP_DOWN,
    note: "Flour, sugar, semai and halwa ingredients on the day and just before.",
  },
  durga_puja: {
    ...NONE,
    name: "Durga Puja",
    kind: "festival",
    recurrence: "dated",
    lengthDays: PUJA_DAYS,
    upliftBp: PUJA_BP,
    rampUpDays: PUJA_BUILD_DAYS,
    rampUpBp: PUJA_BUILD_BP,
    ...NO_RAMP_DOWN,
    note: "Follows the Hindu lunisolar calendar: enter Shashthi to Bijoya Dashami each year.",
  },
  pohela_boishakh: {
    ...NONE,
    name: "Pohela Boishakh",
    kind: "holiday",
    recurrence: "yearly",
    month: APRIL,
    dayOfMonth: BAISAKH_DAY,
    lengthDays: 1,
    upliftBp: BOISHAKH_BP,
    rampUpDays: BOISHAKH_BUILD_DAYS,
    rampUpBp: BOISHAKH_BUILD_BP,
    ...NO_RAMP_DOWN,
    note: "Bangla new year (14 April).",
  },
  payday: {
    ...NONE,
    name: "Monthly payday",
    kind: "other",
    recurrence: "monthly",
    dayOfMonth: 1,
    lengthDays: PAYDAY_DAYS,
    upliftBp: PAYDAY_BP,
    rampUpDays: 0,
    rampUpBp: 0,
    ...NO_RAMP_DOWN,
    note: "Salaries are paid at the start of the month: the monthly shop.",
  },
};

export const addStandardForecastEventsBodySchema = z.strictObject({
  /** Which to add (all by default); ones already added are left as they are. */
  keys: z
    .array(z.enum(STANDARD_FORECAST_EVENT_KEYS))
    .min(1)
    .max(STANDARD_FORECAST_EVENT_KEYS.length)
    .default([...STANDARD_FORECAST_EVENT_KEYS]),
  /**
   * Added switched off by default: review the expected changes for your shops first, since they
   * move reorder quantities once on.
   */
  activate: z.boolean().default(false),
});

const DATES_NOTE_MAX = 300;

/** Dates confirmed for one cycle (after the moon sighting, or this year's Puja dates). */
export const confirmForecastEventDatesBodySchema = z
  .strictObject({
    startsOn: businessDateSchema,
    endsOn: businessDateSchema,
    note: nullableTextSchema(DATES_NOTE_MAX).default(null),
  })
  .refine((body) => body.endsOn >= body.startsOn, {
    error: "The event ends before it starts",
    path: ["endsOn"],
  });

/** A cycle key: "once", a Hijri or Gregorian year, or a month "2026-12". */
export const forecastEventCycleSchema = z
  .string()
  // Matches "1447", "2026" and "2026-12"; rejects "26" and "2026-1".
  // https://regex101.com/?regex=%5E%5Cd%7B4%7D(-%5Cd%7B2%7D)%3F%24&testString=2026-12
  .regex(/^\d{4}(-\d{2})?$/, { error: "A year such as 2026 or 1447, or a month such as 2026-12" });

export const forecastEventDatesParamsSchema = z.strictObject({
  id: idSchema,
  cycle: forecastEventCycleSchema,
});

const MAX_CALENDAR_DAYS = 400;

export const forecastCalendarQuerySchema = z
  .strictObject({
    branchId: idSchema.optional(),
    from: businessDateSchema,
    to: businessDateSchema,
  })
  .refine((query) => query.to >= query.from, {
    error: "Choose an end after the start",
    path: ["to"],
  })
  .refine((query) => businessDaysBetween(query.from, query.to) <= MAX_CALENDAR_DAYS, {
    error: "Show at most 400 days at a time",
    path: ["to"],
  });

export const promotionForecastLiftBodySchema = z.strictObject({
  /** The change in demand this promotion brings; null = learnt from past promotions. */
  upliftBp: z.int().min(0).max(MAX_UPLIFT_BP).nullable(),
});

export interface ForecastCalendarDto {
  readonly from: string;
  readonly to: string;
  readonly events: readonly {
    readonly id: string;
    readonly name: string;
    readonly kind: string;
    readonly recurrence: ForecastEventRecurrence;
    readonly isActive: boolean;
    readonly occurrences: readonly (EventOccurrence & {
      /** First and last day touched, ramps included. */
      readonly impactFrom: string;
      readonly impactTo: string;
      /** The Hijri date of the first day (tabular), for Hijri events. */
      readonly hijri: HijriDate | null;
    })[];
    /** `dated` events: years with no dates entered yet. */
    readonly missingCycles: readonly string[];
  }[];
  /** BIZ-12: planned promotions in the window and the lift the forecast gives them. */
  readonly promotions: readonly {
    readonly id: string;
    readonly name: string;
    readonly startsOn: string;
    readonly endsOn: string | null;
    /** Set for this promotion; null = the product's learnt lift (or the default). */
    readonly forecastUpliftBp: number | null;
  }[];
}
