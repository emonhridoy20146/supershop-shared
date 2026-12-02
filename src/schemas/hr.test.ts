import { describe, expect, it } from "vitest";
import {
  createEmployeeBodySchema,
  createSalaryStructureBodySchema,
  maskTail,
  nidSchema,
  salaryTotals,
  structureOn,
} from "./hr";

const ID = "0194f1c2-7a3b-7c00-8000-000000000001";

describe("HR core (HRM-01, HRM-02)", () => {
  it("adds gross and deductions of a salary structure", () => {
    expect(
      salaryTotals([
        { component: "basic", amountPaisa: 1_000_000 },
        { component: "house_rent", amountPaisa: 500_000 },
        { component: "medical", amountPaisa: 75_000 },
        { component: "deduction", amountPaisa: 25_000 },
      ]),
    ).toEqual({ grossPaisa: 1_575_000, deductionsPaisa: 25_000, netPaisa: 1_550_000 });
  });

  it("finds the structure in force on a day", () => {
    const list = [{ effectiveFrom: "2026-01-01" }, { effectiveFrom: "2026-07-01" }];
    expect(structureOn(list, "2025-12-31")).toBeNull();
    expect(structureOn(list, "2026-06-30")).toEqual({ effectiveFrom: "2026-01-01" });
    expect(structureOn(list, "2026-07-01")).toEqual({ effectiveFrom: "2026-07-01" });
  });

  it("masks and checks personal numbers", () => {
    expect(maskTail("1234567890123")).toBe("••••0123");
    expect(maskTail("12")).toBe("••••");
    expect(maskTail(null)).toBeNull();
    expect(nidSchema.parse("199 1234 5678 90")).toBe("1991234567890");
    expect(nidSchema.safeParse("12345").success).toBe(false);
  });

  it("needs the details of how an employee is paid, and a basic", () => {
    const base = { id: ID, name: "Rahima Khatun", branchId: ID, joinedOn: "2026-01-10" };
    expect(createEmployeeBodySchema.parse(base)).toMatchObject({
      paymentMethod: "cash",
      gender: null,
    });
    expect(createEmployeeBodySchema.safeParse({ ...base, paymentMethod: "bank" }).success).toBe(
      false,
    );
    expect(
      createEmployeeBodySchema.safeParse({
        ...base,
        paymentMethod: "mfs",
        mfsProvider: "bKash",
        mfsNumber: "01712345678",
      }).success,
    ).toBe(true);
    const structure = {
      id: ID,
      effectiveFrom: "2026-01-01",
      components: [{ component: "house_rent", amountPaisa: 5000 }],
    };
    expect(createSalaryStructureBodySchema.safeParse(structure).success).toBe(false);
    expect(
      createSalaryStructureBodySchema.safeParse({
        ...structure,
        components: [
          { component: "basic", amountPaisa: 10_000 },
          { component: "basic", amountPaisa: 5000 },
        ],
      }).success,
    ).toBe(false);
  });
});
