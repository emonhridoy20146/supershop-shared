import { describe, expect, it } from "vitest";
import { paisa } from "../money";
import { buildEmvQr, crc16Ccitt, emvAmount, parseEmvQr } from "./emv-qr";

const account = { tag: "26", guid: "BD.ACQUIRER.QR", merchantId: "1234567890" };

describe("Bangla QR (EMVCo MPM, INT-02)", () => {
  it("uses CRC-16/CCITT-FALSE", () => {
    expect(crc16Ccitt("123456789")).toBe("29B1");
  });

  it("writes amounts in taka with two decimals only when needed", () => {
    expect(emvAmount(paisa(15_000))).toBe("150");
    expect(emvAmount(paisa(15_050))).toBe("150.50");
    expect(emvAmount(paisa(7))).toBe("0.07");
    expect(() => emvAmount(paisa(0))).toThrow();
  });

  it("builds a dynamic code with the amount, BDT and the bill reference, checksummed", () => {
    const qr = buildEmvQr({
      account,
      mcc: "5411",
      merchantName: "SuperShop Bhaluka",
      city: "Mymensingh",
      amountPaisa: paisa(123_450),
      billNumber: "PI-0001",
      terminalLabel: "T1",
    });
    const fields = parseEmvQr(qr);
    expect(fields.get("00")).toBe("01");
    expect(fields.get("01")).toBe("12");
    expect(fields.get("26")).toBe("0014BD.ACQUIRER.QR01101234567890");
    expect(fields.get("53")).toBe("050");
    expect(fields.get("54")).toBe("1234.50");
    expect(fields.get("58")).toBe("BD");
    expect(fields.get("62")).toBe("0107PI-00010702T1");
    const tampered = qr.replace("1234.50", "1234.00");
    expect(() => parseEmvQr(tampered)).toThrow("checksum");
  });

  it("names the outlet: sub-merchant id in the account, store label in 62-03 (PAY-11)", () => {
    const fields = parseEmvQr(
      buildEmvQr({
        account: { ...account, subMerchantId: "OUT07" },
        mcc: "5411",
        merchantName: "Shop",
        city: "Dhaka",
        amountPaisa: paisa(5000),
        billNumber: "PI-0002",
        storeLabel: "OUT07",
      }),
    );
    expect(fields.get("26")).toBe("0014BD.ACQUIRER.QR011012345678900205OUT07");
    expect(fields.get("62")).toBe("0107PI-00020305OUT07");
  });

  it("builds a static code without an amount and refuses a bad template", () => {
    const fields = parseEmvQr(
      buildEmvQr({ account, mcc: "5411", merchantName: "Shop", city: "Dhaka", amountPaisa: null }),
    );
    expect(fields.get("01")).toBe("11");
    expect(fields.has("54")).toBe(false);
    expect(() =>
      buildEmvQr({
        account: { ...account, tag: "12" },
        mcc: "5411",
        merchantName: "Shop",
        city: "Dhaka",
        amountPaisa: null,
      }),
    ).toThrow();
  });
});
