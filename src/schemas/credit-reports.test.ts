import { describe, expect, it } from "vitest";
import { paisa } from "../money";
import {
  creditAgeingBucket,
  creditProvisionBodySchema,
  creditWriteOffBodySchema,
  provisionFor,
} from "./customers";

describe("credit ageing and write-off (CRD-07, CRD-12)", () => {
  it("buckets bills by age", () => {
    expect(creditAgeingBucket(0)).toBe("d0to7");
    expect(creditAgeingBucket(7)).toBe("d0to7");
    expect(creditAgeingBucket(8)).toBe("d8to15");
    expect(creditAgeingBucket(16)).toBe("d16to30");
    expect(creditAgeingBucket(31)).toBe("d31to60");
    expect(creditAgeingBucket(61)).toBe("over60");
  });

  it("writes off named bills once each, or everything", () => {
    const id = "01938a3e-5f1c-7a2b-8c3d-4e5f6a7b8c9d";
    expect(creditWriteOffBodySchema.safeParse({ id, reason: "Shop closed" }).success).toBe(true);
    const item = { itemId: id, amountPaisa: 100 };
    expect(
      creditWriteOffBodySchema.safeParse({ id, reason: "x", items: [item, item] }).success,
    ).toBe(false);
  });
});

describe("doubtful-debt provision (CRD-22)", () => {
  it("provides a bucket's share of what is owed, half up", () => {
    expect(provisionFor(paisa(100_000), 2_500)).toBe(25_000);
    expect(provisionFor(paisa(3), 5_000)).toBe(2);
    expect(provisionFor(paisa(12_345), 0)).toBe(0);
  });

  it("needs a reason and takes an optional date", () => {
    const id = "01938a3e-5f1c-7a2b-8c3d-4e5f6a7b8c9d";
    expect(creditProvisionBodySchema.safeParse({ id, reason: "Month end" }).success).toBe(true);
    expect(
      creditProvisionBodySchema.safeParse({ id, reason: "Month end", asOf: "2026-11-30" }).success,
    ).toBe(true);
    expect(creditProvisionBodySchema.safeParse({ id }).success).toBe(false);
  });
});
