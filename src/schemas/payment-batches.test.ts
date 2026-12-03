import { describe, expect, it } from "vitest";
import { BANK_FILE_FORMATS, chooseRail } from "./payment-batches";

const limits = { rtgsMinPaisa: 10_000_000, npsbMaxPaisa: 50_000_000, beftnMaxPaisa: 5_000_000_000 };

describe("payment rails (PAY-08)", () => {
  it("chooses by amount and urgency", () => {
    expect(chooseRail({ amountPaisa: 2_000_000, urgency: "normal", limits })).toBe("beftn");
    expect(chooseRail({ amountPaisa: 6_000_000_000, urgency: "normal", limits })).toBe("rtgs");
    expect(chooseRail({ amountPaisa: 2_000_000, urgency: "urgent", limits })).toBe("npsb");
    expect(chooseRail({ amountPaisa: 10_000_000, urgency: "urgent", limits })).toBe("rtgs");
    expect(
      chooseRail({
        amountPaisa: 2_000_000,
        urgency: "urgent",
        limits: { ...limits, npsbMaxPaisa: 1_000_000 },
      }),
    ).toBe("beftn");
  });

  it("names every column's field in each bank format", () => {
    for (const format of Object.values(BANK_FILE_FORMATS)) {
      const fields = format.columns.map((column) => column.field);
      expect(fields).toContain("reference");
      expect(fields).toContain("payee_account");
      expect(fields).toContain("amount");
    }
  });
});
