import { describe, expect, it } from "vitest";
import {
  analyticsQueryBodySchema,
  analyticsRefreshBodySchema,
  analyticsScheduleBodySchema,
  assortmentRulesSchema,
  forecastEventBodySchema,
  commissionFor,
  commissionRuleSchema,
  kpiPeriodRange,
  kpiTargetBodySchema,
  lossPreventionQuerySchema,
  supplierScoreWeightsSchema,
  analyticsPeriodRange,
  measureDefinition,
  nextAnalyticsRunOn,
  weekStartOf,
} from "./analytics";

const ID = "0190a3b4-0000-7000-8000-000000000001";

describe("analytics query (BIZ-02)", () => {
  it("accepts a sales cut by month and branch", () => {
    const query = analyticsQueryBodySchema.parse({
      dataset: "sales",
      measures: ["netPaisa", "marginPaisa"],
      dimensions: ["month", "branch"],
      from: "2026-01-01",
      to: "2026-12-31",
    });
    expect(query.limit).toBe(1000);
    expect(query.filters).toEqual({});
    expect(query.sort).toBeNull();
  });

  it("rejects measures and dimensions of another dataset", () => {
    const result = analyticsQueryBodySchema.safeParse({
      dataset: "stock",
      measures: ["netPaisa"],
      dimensions: ["channel"],
      from: "2026-01-01",
      to: "2026-01-31",
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path[0])).toEqual(["measures", "dimensions"]);
  });

  it("rejects a period over two years, a reversed period and a stray sort", () => {
    const base = { dataset: "baskets", measures: ["bills"] } as const;
    expect(
      analyticsQueryBodySchema.safeParse({ ...base, from: "2024-01-01", to: "2026-01-02" }).success,
    ).toBe(false);
    expect(
      analyticsQueryBodySchema.safeParse({ ...base, from: "2026-02-01", to: "2026-01-01" }).success,
    ).toBe(false);
    expect(
      analyticsQueryBodySchema.safeParse({
        ...base,
        from: "2026-01-01",
        to: "2026-01-31",
        sort: { key: "netPaisa" },
      }).success,
    ).toBe(false);
  });

  it("marks cost measures", () => {
    expect(measureDefinition("sales", "marginBp")?.needsCost).toBe(true);
    expect(measureDefinition("sales", "netPaisa")?.needsCost).toBe(false);
    expect(measureDefinition("sales", "toString")).toBeNull();
  });
});

describe("analytics schedules", () => {
  const schedule = {
    id: ID,
    name: "Weekly sales",
    query: { dataset: "sales", measures: ["netPaisa"], dimensions: ["branch"] },
    period: "last_week",
    frequency: "weekly",
    recipients: ["owner@example.com"],
  };

  it("needs the weekday for a weekly email", () => {
    expect(analyticsScheduleBodySchema.safeParse(schedule).success).toBe(false);
    expect(analyticsScheduleBodySchema.parse({ ...schedule, weekday: 6 }).isActive).toBe(true);
  });

  it("refuses a repeated recipient and dates in the saved query", () => {
    expect(
      analyticsScheduleBodySchema.safeParse({
        ...schedule,
        weekday: 6,
        recipients: ["a@example.com", "A@example.com"],
      }).success,
    ).toBe(false);
    expect(
      analyticsScheduleBodySchema.safeParse({
        ...schedule,
        weekday: 6,
        query: { ...schedule.query, from: "2026-01-01" },
      }).success,
    ).toBe(false);
  });

  it("bounds a refresh", () => {
    expect(
      analyticsRefreshBodySchema.safeParse({ from: "2026-01-01", to: "2026-01-31" }).success,
    ).toBe(true);
    expect(
      analyticsRefreshBodySchema.safeParse({ from: "2023-01-01", to: "2026-01-31" }).success,
    ).toBe(false);
  });
});

describe("schedule dates", () => {
  it("covers whole finished days", () => {
    // 2026-12-07 is a Monday; its week started on Saturday 5 December.
    expect(weekStartOf("2026-12-07")).toBe("2026-12-05");
    expect(analyticsPeriodRange("yesterday", "2026-12-07")).toEqual({
      from: "2026-12-06",
      to: "2026-12-06",
    });
    expect(analyticsPeriodRange("last_7_days", "2026-12-07")).toEqual({
      from: "2026-11-30",
      to: "2026-12-06",
    });
    expect(analyticsPeriodRange("last_week", "2026-12-07")).toEqual({
      from: "2026-11-28",
      to: "2026-12-04",
    });
    expect(analyticsPeriodRange("month_to_date", "2026-12-01")).toEqual({
      from: "2026-11-01",
      to: "2026-11-30",
    });
    expect(analyticsPeriodRange("last_month", "2026-03-15")).toEqual({
      from: "2026-02-01",
      to: "2026-02-28",
    });
    expect(analyticsPeriodRange("last_30_days", "2026-12-07")).toEqual({
      from: "2026-11-07",
      to: "2026-12-06",
    });
  });

  it("finds the next send day", () => {
    expect(
      nextAnalyticsRunOn({ frequency: "daily", weekday: null, monthDay: null }, "2026-12-31"),
    ).toBe("2027-01-01");
    expect(
      nextAnalyticsRunOn({ frequency: "weekly", weekday: 6, monthDay: null }, "2026-12-07"),
    ).toBe("2026-12-12");
    expect(
      nextAnalyticsRunOn({ frequency: "weekly", weekday: 1, monthDay: null }, "2026-12-07"),
    ).toBe("2026-12-14");
    expect(
      nextAnalyticsRunOn({ frequency: "monthly", weekday: null, monthDay: 5 }, "2026-12-04"),
    ).toBe("2026-12-05");
    expect(
      nextAnalyticsRunOn({ frequency: "monthly", weekday: null, monthDay: 5 }, "2026-12-05"),
    ).toBe("2027-01-05");
    expect(
      nextAnalyticsRunOn({ frequency: "monthly", weekday: null, monthDay: 1 }, "2026-01-31"),
    ).toBe("2026-02-01");
  });
});

describe("forecast events and assortment rules (BIZ-03, 04)", () => {
  it("bounds an event and its lift", () => {
    const event = {
      id: ID,
      name: "Eid-ul-Fitr",
      kind: "festival",
      startsOn: "2027-03-08",
      endsOn: "2027-03-12",
      upliftBp: 8000,
    };
    expect(forecastEventBodySchema.parse(event)).toMatchObject({ branchIds: null, isActive: true });
    expect(forecastEventBodySchema.safeParse({ ...event, endsOn: "2027-03-01" }).success).toBe(
      false,
    );
    expect(forecastEventBodySchema.safeParse({ ...event, upliftBp: -9500 }).success).toBe(false);
  });

  it("keeps the class limits in order", () => {
    const rules = { windowWeeks: 13, aShareBp: 8000, bShareBp: 9500, xCvBp: 5000, yCvBp: 10000 };
    expect(assortmentRulesSchema.safeParse(rules).success).toBe(true);
    expect(assortmentRulesSchema.safeParse({ ...rules, bShareBp: 7000 }).success).toBe(false);
    expect(assortmentRulesSchema.safeParse({ ...rules, yCvBp: 4000 }).success).toBe(false);
  });
});

describe("KPI targets and periods (BIZ-10)", () => {
  it("finds the period around a day", () => {
    expect(kpiPeriodRange("day", "2026-12-07")).toEqual({
      startsOn: "2026-12-07",
      endsOn: "2026-12-07",
    });
    // 2026-12-07 is a Monday; weeks start on Saturday.
    expect(kpiPeriodRange("week", "2026-12-07")).toEqual({
      startsOn: "2026-12-05",
      endsOn: "2026-12-11",
    });
    expect(kpiPeriodRange("month", "2026-02-14")).toEqual({
      startsOn: "2026-02-01",
      endsOn: "2026-02-28",
    });
    expect(kpiPeriodRange("month", "2026-12-07")).toEqual({
      startsOn: "2026-12-01",
      endsOn: "2026-12-31",
    });
    expect(kpiPeriodRange("quarter", "2026-11-30")).toEqual({
      startsOn: "2026-10-01",
      endsOn: "2026-12-31",
    });
    expect(kpiPeriodRange("quarter", "2026-05-01")).toEqual({
      startsOn: "2026-04-01",
      endsOn: "2026-06-30",
    });
    expect(kpiPeriodRange("year", "2028-02-29")).toEqual({
      startsOn: "2028-01-01",
      endsOn: "2028-12-31",
    });
  });

  it("checks the KPI against its subject", () => {
    const base = { id: ID, kpi: "net_sales", period: "month", periodOf: "2026-12-01", target: 100 };
    expect(kpiTargetBodySchema.parse({ ...base, subject: "business" }).alertBelowBp).toBe(9000);
    expect(kpiTargetBodySchema.safeParse({ ...base, subject: "branch" }).success).toBe(false);
    expect(
      kpiTargetBodySchema.safeParse({ ...base, subject: "business", subjectId: ID }).success,
    ).toBe(false);
    expect(
      kpiTargetBodySchema.safeParse({ ...base, subject: "staff", subjectId: ID, kpi: "margin_bp" })
        .success,
    ).toBe(false);
    expect(
      kpiTargetBodySchema.safeParse({ ...base, subject: "supplier", subjectId: ID }).success,
    ).toBe(false);
  });

  it("keeps loss-prevention periods ordered", () => {
    expect(lossPreventionQuerySchema.parse({ from: "2026-12-01", to: "2026-12-07" }).by).toBe(
      "cashier",
    );
    expect(
      lossPreventionQuerySchema.safeParse({ from: "2026-12-07", to: "2026-12-01" }).success,
    ).toBe(false);
  });
});

describe("scorecards (SRM-06, WMS-12)", () => {
  it("needs supplier weights that add up to 100 %", () => {
    const weights = {
      onTimeBp: 3000,
      fillRateBp: 3000,
      qualityBp: 2000,
      priceBp: 1000,
      claimsBp: 1000,
    };
    expect(supplierScoreWeightsSchema.safeParse(weights).success).toBe(true);
    expect(supplierScoreWeightsSchema.safeParse({ ...weights, claimsBp: 900 }).success).toBe(false);
  });

  it("sets supplier and warehouse KPI targets", () => {
    const base = { id: ID, subjectId: ID, period: "month", periodOf: "2026-12-01", target: 9000 };
    expect(
      kpiTargetBodySchema.safeParse({
        ...base,
        subject: "supplier",
        kpi: "on_time_bp",
        branchId: ID,
      }).success,
    ).toBe(true);
    expect(
      kpiTargetBodySchema.safeParse({ ...base, subject: "warehouse", kpi: "pick_accuracy_bp" })
        .success,
    ).toBe(true);
    expect(
      kpiTargetBodySchema.safeParse({
        ...base,
        subject: "warehouse",
        kpi: "pick_accuracy_bp",
        branchId: ID,
      }).success,
    ).toBe(false);
    expect(
      kpiTargetBodySchema.safeParse({ ...base, subject: "supplier", kpi: "net_sales" }).success,
    ).toBe(false);
  });
});

describe("commission schemes (HRM-09)", () => {
  const rule = commissionRuleSchema.parse({
    basis: "net_sales",
    tiers: [
      { from: 0, rate: 100 },
      { from: 10_000_000, rate: 200 },
    ],
  });

  it("pays the reached tier on the whole amount, or each slice at its tier", () => {
    // ৳1,50,000 of sales: 2 % on all of it, or 1 % of ৳1,00,000 + 2 % of ৳50,000.
    expect(commissionFor(rule, 15_000_000)).toBe(300_000);
    expect(commissionFor({ ...rule, method: "marginal" }, 15_000_000)).toBe(200_000);
    expect(commissionFor({ ...rule, minimum: 20_000_000 }, 15_000_000)).toBe(0);
    expect(commissionFor({ ...rule, capPaisa: 250_000 }, 15_000_000)).toBe(250_000);
    expect(commissionFor(rule, -5)).toBe(0);
    // Quantity: ৳2 a unit on 3.5 units.
    const units = commissionRuleSchema.parse({
      basis: "quantity",
      tiers: [{ from: 0, rate: 200 }],
    });
    expect(commissionFor(units, 3500)).toBe(700);
  });

  it("checks the tiers", () => {
    const base = { basis: "net_sales", tiers: [{ from: 0, rate: 100 }] };
    expect(
      commissionRuleSchema.safeParse({ ...base, tiers: [{ from: 5, rate: 100 }] }).success,
    ).toBe(false);
    expect(
      commissionRuleSchema.safeParse({
        ...base,
        tiers: [
          { from: 0, rate: 100 },
          { from: 0, rate: 200 },
        ],
      }).success,
    ).toBe(false);
    expect(
      commissionRuleSchema.safeParse({ ...base, tiers: [{ from: 0, rate: 10_001 }] }).success,
    ).toBe(false);
  });
});
