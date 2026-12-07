import { describe, expect, it } from "vitest";
import {
  adjustGiftCardBodySchema,
  giftCardCodeSchema,
  maskGiftCardCode,
  sellGiftCardsBodySchema,
  walletAdjustBodySchema,
} from "./stored-value";

const id = "01935b2a-6c3e-7a10-8b2c-3d4e5f607182";

describe("gift card numbers (MKT-05)", () => {
  it("accepts 16 digits as printed and masks all but the last four", () => {
    expect(giftCardCodeSchema.parse("1234 5678-9012 3456")).toBe("1234567890123456");
    expect(giftCardCodeSchema.safeParse("1234").success).toBe(false);
    expect(giftCardCodeSchema.safeParse("12345678901234AB").success).toBe(false);
    expect(maskGiftCardCode("3456")).toBe("•••• •••• •••• 3456");
  });

  it("needs a reference for non-cash sales and a non-zero correction", () => {
    const base = { id, cards: [{ amountPaisa: 50_000 }] };
    expect(sellGiftCardsBodySchema.safeParse({ ...base, method: "cash" }).success).toBe(true);
    expect(sellGiftCardsBodySchema.safeParse({ ...base, method: "bkash" }).success).toBe(false);
    expect(adjustGiftCardBodySchema.safeParse({ id, amountPaisa: 0, reason: "x" }).success).toBe(
      false,
    );
    expect(
      walletAdjustBodySchema.safeParse({
        id,
        customerId: id,
        kind: "cashback",
        amountPaisa: -100,
        reason: "x",
      }).success,
    ).toBe(false);
  });
});
