import { describe, expect, it } from "vitest";
import { forecastEventBodySchema } from "./analytics";
import {
  STANDARD_FORECAST_EVENTS,
  STANDARD_FORECAST_EVENT_KEYS,
  type ForecastEventRule,
  forecastCalendarQuerySchema,
  gregorianToHijri,
  hijriMonthDays,
  hijriToGregorian,
  missingCycles,
  occurrencesBetween,
  ruleProblems,
  upliftOnDay,
} from "./event-calendar";

const base: ForecastEventRule = {
  recurrence: "once",
  startsOn: null,
  endsOn: null,
  hijriMonth: null,
  hijriDay: null,
  month: null,
  dayOfMonth: null,
  lengthDays: null,
  upliftBp: 0,
  rampUpDays: 0,
  rampUpBp: 0,
  rampDownDays: 0,
  rampDownBp: 0,
};

describe("Hijri calendar (BIZ-11, D-214)", () => {
  it("converts tabular Hijri dates both ways", () => {
    expect(hijriToGregorian({ year: 1446, month: 9, day: 1 })).toBe("2025-03-01");
    expect(hijriToGregorian({ year: 1447, month: 9, day: 1 })).toBe("2026-02-18");
    expect(hijriToGregorian({ year: 1447, month: 10, day: 1 })).toBe("2026-03-20");
    expect(hijriToGregorian({ year: 1447, month: 12, day: 10 })).toBe("2026-05-27");
    expect(gregorianToHijri("2026-12-08")).toEqual({ year: 1448, month: 6, day: 27 });
    ["2024-01-01", "2026-02-28", "2028-12-31", "2030-07-15"].forEach((day) => {
      expect(hijriToGregorian(gregorianToHijri(day))).toBe(day);
    });
  });

  it("knows month lengths, with the leap day in Dhu al-Hijjah", () => {
    expect(hijriMonthDays(1447, 1)).toBe(30);
    expect(hijriMonthDays(1447, 2)).toBe(29);
    // Years 2, 5, 7, 10, 13, 16, 18, 21, 24, 26 and 29 of each 30-year cycle are leap years.
    expect([1445, 1446, 1447, 1448].map((year) => hijriMonthDays(year, 12))).toEqual([
      30, 29, 30, 29,
    ]);
  });
});

describe("Event rules and occurrences (BIZ-11, BIZ-12)", () => {
  it("says which fields a recurrence needs and refuses the others", () => {
    expect(ruleProblems({ ...base, recurrence: "hijri", hijriMonth: 9 })).toEqual([
      { path: "hijriDay", message: "Required for this kind of date" },
      { path: "lengthDays", message: "Required for this kind of date" },
    ]);
    expect(
      ruleProblems({
        ...base,
        startsOn: "2027-01-02",
        endsOn: "2027-01-01",
        month: 4,
        rampUpBp: 5,
      }),
    ).toEqual([
      { path: "month", message: "Leave empty for this kind of date" },
      { path: "endsOn", message: "The event ends before it starts" },
      { path: "rampUpBp", message: "Set the days of the build-up" },
    ]);
    STANDARD_FORECAST_EVENT_KEYS.forEach((key) => {
      expect(
        ruleProblems({ ...STANDARD_FORECAST_EVENTS[key], startsOn: null, endsOn: null }),
      ).toEqual([]);
    });
  });

  it("expands Hijri, yearly and monthly events with the moon-sighting adjustment", () => {
    const ramadan = { ...STANDARD_FORECAST_EVENTS.ramadan, startsOn: null, endsOn: null };
    expect(occurrencesBetween(ramadan, "2026-01-01", "2026-12-31", [], 0)).toEqual([
      { cycle: "1447", startsOn: "2026-02-18", endsOn: "2026-03-18", source: "computed" },
    ]);
    expect(occurrencesBetween(ramadan, "2026-01-01", "2026-12-31", [], 1)[0]?.startsOn).toBe(
      "2026-02-19",
    );
    // The confirmed date (after the sighting) replaces the computed one of its cycle.
    const confirmed = [{ cycle: "1447", startsOn: "2026-02-19", endsOn: "2026-03-20" }];
    expect(occurrencesBetween(ramadan, "2026-01-01", "2026-12-31", confirmed, 0)).toEqual([
      { ...confirmed[0], source: "confirmed" },
    ]);
    // The build-up days before an occurrence count: a range ending just before still sees it.
    expect(occurrencesBetween(ramadan, "2026-02-12", "2026-02-12", [], 0)).toHaveLength(1);
    expect(occurrencesBetween(ramadan, "2026-02-10", "2026-02-10", [], 0)).toHaveLength(0);

    const boishakh = { ...STANDARD_FORECAST_EVENTS.pohela_boishakh, startsOn: null, endsOn: null };
    expect(
      occurrencesBetween(boishakh, "2027-01-01", "2028-12-31", [], 0).map((o) => o.startsOn),
    ).toEqual(["2027-04-14", "2028-04-14"]);

    const payday = { ...base, recurrence: "monthly" as const, dayOfMonth: 31, lengthDays: 2 };
    expect(occurrencesBetween(payday, "2027-02-01", "2027-03-02", [], 0)).toEqual([
      { cycle: "2027-01", startsOn: "2027-01-31", endsOn: "2027-02-01", source: "computed" },
      { cycle: "2027-02", startsOn: "2027-02-28", endsOn: "2027-03-01", source: "computed" },
    ]);
  });

  it("takes only entered dates for a dated event and lists the years still missing", () => {
    const puja = { ...STANDARD_FORECAST_EVENTS.durga_puja, startsOn: null, endsOn: null };
    const dates = [{ cycle: "2027", startsOn: "2027-10-13", endsOn: "2027-10-17" }];
    expect(occurrencesBetween(puja, "2027-01-01", "2028-12-31", dates, 0)).toEqual([
      { ...dates[0], source: "confirmed" },
    ]);
    expect(missingCycles(puja, "2027-01-01", "2028-12-31", dates)).toEqual(["2028"]);
    expect(
      missingCycles(
        { ...base, startsOn: "2027-01-01", endsOn: "2027-01-01" },
        "2027-01-01",
        "2028-01-01",
        [],
      ),
    ).toEqual([]);
  });

  it("ramps demand up before an event and down after it", () => {
    const rule = {
      upliftBp: 3000,
      rampUpDays: 4,
      rampUpBp: 2000,
      rampDownDays: 2,
      rampDownBp: -1000,
    };
    const occurrence = { startsOn: "2027-03-10", endsOn: "2027-03-11" };
    const days = [
      "03-05",
      "03-06",
      "03-07",
      "03-08",
      "03-09",
      "03-10",
      "03-11",
      "03-12",
      "03-13",
      "03-14",
    ];
    expect(days.map((day) => upliftOnDay(rule, occurrence, `2027-${day}`))).toEqual([
      0, 500, 1000, 1500, 2000, 3000, 3000, -1000, -500, 0,
    ]);
  });
});

describe("Event schemas", () => {
  it("checks the rule of a new event and limits the calendar window", () => {
    const event = {
      id: "01900000-0000-7000-8000-000000000001",
      name: "Ramadan",
      kind: "festival",
      recurrence: "hijri",
      hijriMonth: 9,
      hijriDay: 1,
      lengthDays: 29,
      upliftBp: 2500,
    };
    expect(forecastEventBodySchema.parse(event)).toMatchObject({ startsOn: null, rampUpDays: 0 });
    expect(forecastEventBodySchema.safeParse({ ...event, startsOn: "2027-01-01" }).success).toBe(
      false,
    );
    expect(
      forecastCalendarQuerySchema.safeParse({ from: "2027-01-01", to: "2028-06-01" }).success,
    ).toBe(false);
  });
});
