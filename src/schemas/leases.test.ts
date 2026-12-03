import { describe, expect, it } from "vitest";
import { leasePresentValue, leaseSchedule } from "./leases";

describe("lease accounting (FIN-13)", () => {
  it("discounts the rent exactly", () => {
    expect(leasePresentValue({ monthlyRentPaisa: 1_000_000, months: 12, rateBp: 0 })).toBe(
      12_000_000,
    );
    // ৳10,000 a month for 12 months at 12 % a year (1 % a month): 112,550.77.
    expect(leasePresentValue({ monthlyRentPaisa: 1_000_000, months: 12, rateBp: 1_200 })).toBe(
      11_255_077,
    );
  });

  it("schedules interest, principal and depreciation down to exactly zero", () => {
    const { presentValuePaisa, rows } = leaseSchedule({
      monthlyRentPaisa: 1_000_000,
      months: 12,
      rateBp: 1_200,
    });
    expect(rows[0]).toMatchObject({
      openingPaisa: 11_255_077,
      interestPaisa: 112_551,
      principalPaisa: 887_449,
      depreciationPaisa: 937_923,
    });
    expect(rows.at(-1)?.closingPaisa).toBe(0);
    const sum = (key: "interestPaisa" | "principalPaisa" | "depreciationPaisa") =>
      rows.reduce((total, row) => total + row[key], 0);
    expect(sum("principalPaisa")).toBe(presentValuePaisa);
    expect(sum("depreciationPaisa")).toBe(presentValuePaisa);
    expect(sum("interestPaisa") + sum("principalPaisa")).toBe(12_000_000);
  });
});
