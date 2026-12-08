import { describe, expect, it } from "vitest";
import {
  sendEReceiptBodySchema,
  submitReceiptCaptureBodySchema,
  roundingLedgerQuerySchema,
} from "./e-receipts";
import { saleBodyObjectSchema } from "./sales";

describe("e-receipts and small change (POS-27, POS-33, D-195)", () => {
  it("normalises a typed number and refuses a channel named twice", () => {
    expect(sendEReceiptBodySchema.parse({ phone: "01712-345678" })).toMatchObject({
      phone: "01712345678",
      validDays: 30,
    });
    expect(sendEReceiptBodySchema.safeParse({ channels: ["sms", "sms"] }).success).toBe(false);
  });

  it("asks the display page for the address its channel needs", () => {
    expect(
      submitReceiptCaptureBodySchema.safeParse({ channel: "email", phone: "01712345678" }).success,
    ).toBe(false);
    expect(
      submitReceiptCaptureBodySchema.parse({ channel: "whatsapp", phone: "01712345678" }),
    ).toMatchObject({ channel: "whatsapp", phone: "01712345678" });
  });

  it("takes change credit on a sale and filters the rounding ledger by kind", () => {
    const field = saleBodyObjectSchema.shape.changeCredit;
    expect(field.parse({ to: "wallet", amountPaisa: 200 })).toEqual({
      to: "wallet",
      amountPaisa: 200,
    });
    expect(field.safeParse({ to: "cash", amountPaisa: 200 }).success).toBe(false);
    expect(saleBodyObjectSchema.shape.changeCredit.parse(undefined)).toBeNull();
    expect(roundingLedgerQuerySchema.safeParse({ kind: "change_to_points" }).success).toBe(true);
    expect(roundingLedgerQuerySchema.safeParse({ kind: "tips" }).success).toBe(false);
  });
});
