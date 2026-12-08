import { describe, expect, it } from "vitest";
import { COUNTER_PAYMENT_METHODS } from "../pricing/constants";
import { SETTING_DEFINITIONS } from "../settings";
import {
  banglaQrMerchantSchema,
  sendOrderPayLinkBodySchema,
  createGatewaySettlementBodySchema,
  createQrIntentBodySchema,
  gatewaySettlementLineInputSchema,
  transactionIdSchema,
} from "./online-payments";
import { salePaymentInputSchema } from "./sales";

const id = "01935b2a-6c3e-7a10-8b2c-3d4e5f607182";

describe("online payments (D-170)", () => {
  it("keeps gateway prepayments and cash on delivery off the counter", () => {
    expect(COUNTER_PAYMENT_METHODS).not.toContain("online");
    expect(COUNTER_PAYMENT_METHODS).not.toContain("cod");
    expect(COUNTER_PAYMENT_METHODS).toContain("bangla_qr");
  });

  it("checks a Bangla QR merchant account against the EMVCo field rules", () => {
    const merchant = {
      tag: "26",
      guid: "bd.gov.bb.qr",
      merchantId: "M0001234",
      mcc: "5411",
      merchantName: "SuperShop",
      city: "Dhaka",
      callback: true,
    };
    expect(banglaQrMerchantSchema.safeParse(merchant).success).toBe(true);
    expect(banglaQrMerchantSchema.safeParse({ ...merchant, tag: "52" }).success).toBe(false);
    expect(banglaQrMerchantSchema.safeParse({ ...merchant, mcc: "541" }).success).toBe(false);
    expect(
      banglaQrMerchantSchema.safeParse({ ...merchant, city: "Dhaka North City" }).success,
    ).toBe(false);
    // PAY-11 (D-203): a stored account without a sub-merchant id still reads.
    expect(banglaQrMerchantSchema.parse(merchant).subMerchantId).toBeNull();
    expect(banglaQrMerchantSchema.safeParse({ ...merchant, subMerchantId: "OUT-7" }).success).toBe(
      false,
    );
    expect(SETTING_DEFINITIONS["payments.banglaQrSettlementAccountId"].defaultValue).toBeNull();
    expect(SETTING_DEFINITIONS["payments.banglaQrMerchant"].defaultValue).toBeNull();
    expect(SETTING_DEFINITIONS["payments.onlineGateways"].defaultValue).toEqual([]);
  });

  it("reads transaction ids in capitals and takes a QR for a positive amount", () => {
    expect(transactionIdSchema.parse(" 9bc4xk2l7q ")).toBe("9BC4XK2L7Q");
    expect(transactionIdSchema.safeParse("AB").success).toBe(false);
    expect(createQrIntentBodySchema.safeParse({ id, terminalId: id, amountPaisa: 0 }).success).toBe(
      false,
    );
    expect(
      createQrIntentBodySchema.parse({ id, terminalId: id, amountPaisa: 15_050 }).billRef,
    ).toBeNull();
    const payment = salePaymentInputSchema.parse({
      method: "bangla_qr",
      amountPaisa: 15_050,
      intentId: id,
    });
    expect(payment).toMatchObject({ intentId: id });
  });

  it("refuses zero settlement lines, negative fees and repeated transactions", () => {
    expect(
      gatewaySettlementLineInputSchema.safeParse({ transactionId: "T1", amountPaisa: 0 }).success,
    ).toBe(false);
    expect(
      gatewaySettlementLineInputSchema.safeParse({
        transactionId: "T1",
        amountPaisa: 100,
        feePaisa: -1,
      }).success,
    ).toBe(false);
    const body = {
      id,
      provider: "bkash",
      settledOn: "2026-12-07",
      reference: "B-1",
      cashAccountId: id,
      netPaisa: 100,
      lines: [
        { transactionId: "t1", amountPaisa: 100 },
        { transactionId: "T1", amountPaisa: -50 },
      ],
    };
    expect(createGatewaySettlementBodySchema.safeParse(body).success).toBe(false);
  });
});

describe("order pay links (PAY-12, D-204)", () => {
  it("takes each channel once, another payer's mobile and a bounded extension", () => {
    expect(sendOrderPayLinkBodySchema.parse({})).toEqual({});
    expect(sendOrderPayLinkBodySchema.safeParse({ channels: ["sms", "sms"] }).success).toBe(false);
    expect(sendOrderPayLinkBodySchema.safeParse({ extendMinutes: 1441 }).success).toBe(false);
    expect(SETTING_DEFINITIONS["payments.payLinkChannels"].defaultValue).toEqual([
      "whatsapp",
      "sms",
    ]);
  });
});
