import { describe, expect, it } from "vitest";
import { paisa } from "../money";
import { monthRange, returnedLineVat, vatMonthSchema } from "./vat";

describe("VAT helpers (VAT-04, VAT-05)", () => {
  it("takes the receipt line's VAT in proportion to the value returned", () => {
    const line = { receiptLineTotalPaisa: paisa(115_000), receiptLineVatPaisa: paisa(15_000) };
    expect(returnedLineVat({ ...line, returnedTotalPaisa: paisa(115_000) })).toBe(15_000);
    expect(returnedLineVat({ ...line, returnedTotalPaisa: paisa(23_000) })).toBe(3_000);
    // 15,000 × 1 / 115,000 = 0.13 → 0; half up at 0.5.
    expect(returnedLineVat({ ...line, returnedTotalPaisa: paisa(1) })).toBe(0);
    expect(returnedLineVat({ ...line, returnedTotalPaisa: paisa(4) })).toBe(1);
    expect(returnedLineVat({ ...line, returnedTotalPaisa: paisa(200_000) })).toBe(15_000);
    expect(
      returnedLineVat({
        returnedTotalPaisa: paisa(100),
        receiptLineTotalPaisa: paisa(0),
        receiptLineVatPaisa: paisa(0),
      }),
    ).toBe(0);
  });

  it("knows the days of a VAT month", () => {
    expect(monthRange("2026-02")).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(monthRange("2028-02")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
    expect(monthRange("2026-11")).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    expect(vatMonthSchema.safeParse("2026-13").success).toBe(false);
  });
});
