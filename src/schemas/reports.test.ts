import { describe, expect, it } from "vitest";
import { PERMISSIONS } from "../permissions";
import { posEventInputSchema } from "./sales";
import { REPORT_GROUP_PERMISSIONS, REPORT_GROUPS, REPORTS, reportDefinition } from "./reports";

describe("report catalogue (RPT-07)", () => {
  it("has unique keys, a real permission per group and a default for every choice", () => {
    const keys = REPORTS.map((report) => report.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const group of REPORT_GROUPS) {
      expect(PERMISSIONS).toContain(REPORT_GROUP_PERMISSIONS[group]);
    }
    for (const report of REPORTS) {
      const filters: readonly string[] = report.filters;
      expect(filters.includes("groupBy")).toBe("groupBy" in report);
      expect(filters.includes("days")).toBe("defaultDays" in report);
    }
    expect(reportDefinition("gross_margin")?.group).toBe("profit");
    expect(reportDefinition("nope")).toBeUndefined();
  });

  it("takes drawer opens without lines and other events with them", () => {
    const base = {
      id: "01938a3e-5f1c-7a2b-8c3d-4e5f6a7b8c9d",
      occurredAt: "2026-11-30T08:00:00.000Z",
      cartId: "01938a3e-5f1c-7a2b-8c3d-4e5f6a7b8c9e",
      reason: "Change for a customer",
    };
    expect(
      posEventInputSchema.safeParse({ ...base, type: "drawer_opened", lines: [] }).success,
    ).toBe(true);
    expect(
      posEventInputSchema.safeParse({ ...base, type: "bill_cancelled", lines: [] }).success,
    ).toBe(false);
  });
});
