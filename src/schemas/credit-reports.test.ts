import { describe, expect, it } from "vitest";
import { creditAgeingBucket, creditWriteOffBodySchema } from "./customers";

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
