import { describe, expect, it } from "vitest";
import { uuidv7 } from "../ids";
import { setBundleBodySchema } from "./catalog";

describe("setBundleBodySchema", () => {
  it("takes two or more distinct components, or none to unbundle", () => {
    const a = uuidv7();
    const b = uuidv7();
    expect(
      setBundleBodySchema.safeParse({
        components: [
          { variantId: a, qtyMilli: 1000 },
          { variantId: b, qtyMilli: 500 },
        ],
      }).success,
    ).toBe(true);
    expect(setBundleBodySchema.safeParse({ components: [] }).success).toBe(true);
    expect(
      setBundleBodySchema.safeParse({ components: [{ variantId: a, qtyMilli: 2000 }] }).success,
    ).toBe(false);
    expect(
      setBundleBodySchema.safeParse({
        components: [
          { variantId: a, qtyMilli: 1000 },
          { variantId: a, qtyMilli: 1000 },
        ],
      }).success,
    ).toBe(false);
    expect(
      setBundleBodySchema.safeParse({
        components: [
          { variantId: a, qtyMilli: 0 },
          { variantId: b, qtyMilli: 1000 },
        ],
      }).success,
    ).toBe(false);
  });
});
