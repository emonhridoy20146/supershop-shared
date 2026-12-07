import { describe, expect, it } from "vitest";
import {
  createFixtureBodySchema,
  eslAckBodySchema,
  setPlanogramBodySchema,
  slotCapacityMilli,
  slotMinDisplayMilli,
  slotStatus,
} from "./shelf";

const ID = "0190a8b4-7c6e-7d2a-9f3b-1c2d3e4f5a6b";

describe("planogram slots", () => {
  it("derives capacity from facings, depth and stack", () => {
    expect(slotCapacityMilli({ facings: 3, depth: 4, stack: 2, capacityMilli: null })).toBe(24_000);
    expect(slotCapacityMilli({ facings: 3, depth: 4, stack: 2, capacityMilli: 5_500 })).toBe(5_500);
  });

  it("defaults the minimum on show to one row of facings, capped at capacity", () => {
    const slot = { facings: 3, depth: 4, stack: 1, capacityMilli: null, minDisplayMilli: null };
    expect(slotMinDisplayMilli(slot)).toBe(3_000);
    expect(slotMinDisplayMilli({ ...slot, minDisplayMilli: 7_000 })).toBe(7_000);
    expect(slotMinDisplayMilli({ ...slot, capacityMilli: 2_000 })).toBe(2_000);
  });

  it("grades a slot by branch stock", () => {
    const base = { minDisplayMilli: 3_000, branchCapacityMilli: 12_000 };
    expect(slotStatus({ ...base, onHandMilli: 0 })).toBe("out_of_stock");
    expect(slotStatus({ ...base, onHandMilli: -1_000 })).toBe("out_of_stock");
    expect(slotStatus({ ...base, onHandMilli: 2_000 })).toBe("replenish");
    expect(slotStatus({ ...base, onHandMilli: 3_000 })).toBe("ok");
    expect(slotStatus({ ...base, onHandMilli: 12_000 })).toBe("ok");
    expect(slotStatus({ ...base, onHandMilli: 12_001 })).toBe("backstock");
  });
});

describe("planogram bodies", () => {
  it("upper-cases fixture codes and rejects bad ones", () => {
    const body = {
      id: ID,
      branchId: ID,
      name: "Dairy",
      kind: "chiller",
      bays: 2,
      shelvesPerBay: 5,
    };
    expect(createFixtureBodySchema.parse({ ...body, code: "c-01" }).code).toBe("C-01");
    expect(createFixtureBodySchema.safeParse({ ...body, code: "-C" }).success).toBe(false);
  });

  it("refuses two items in one slot", () => {
    const slot = { bay: 1, shelf: 1, position: 1, variantId: ID, facings: 2, depth: 3 };
    expect(setPlanogramBodySchema.safeParse({ positions: [slot, slot] }).success).toBe(false);
    const parsed = setPlanogramBodySchema.parse({ positions: [slot, { ...slot, position: 2 }] });
    expect(parsed.positions[0]?.stack).toBe(1);
  });
});

describe("shelf label acknowledgements", () => {
  it("needs at least one change", () => {
    expect(eslAckBodySchema.safeParse({ branchId: ID }).success).toBe(false);
    expect(eslAckBodySchema.parse({ branchId: ID, shown: [4] }).failed).toEqual([]);
  });
});
