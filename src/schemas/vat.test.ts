import { describe, expect, it } from "vitest";
import { paisa } from "../money";
import {
  inputClaimDeadline,
  lateInputClaimBodySchema,
  monthAfter,
  register621QuerySchema,
  vatReturnDueDate,
  vatReturnExportQuerySchema,
  monthRange,
  returnedLineVat,
  vatMonthSchema,
} from "./vat";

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

describe("input VAT claim deadline (VAT-16)", () => {
  it("moves whole months and ends on the last day of the deadline month", () => {
    expect(monthAfter("2026-11-30", 0)).toBe("2026-11");
    expect(monthAfter("2026-11-30", 4)).toBe("2027-03");
    expect(monthAfter("2026-01-31", 1)).toBe("2026-02");
    expect(inputClaimDeadline("2026-11-05", 4)).toBe("2027-03-31");
    expect(inputClaimDeadline("2027-10-01", 4)).toBe("2028-02-29");
  });

  it("takes a late claim with the Mushak-6.3 details", () => {
    const body = {
      id: "01938a3e-5f1c-7a2b-8c3d-4e5f6a7b8c9d",
      mushakNo: "6.3-1001",
      mushakDate: "2026-11-02",
      reason: "Mushak arrived late",
    };
    expect(lateInputClaimBodySchema.safeParse(body).success).toBe(true);
    expect(lateInputClaimBodySchema.safeParse({ ...body, mushakNo: "" }).success).toBe(false);
  });
});

describe("Mushak-9.1 due date (VAT-12)", () => {
  it("falls on the due day of the next month, never past its end", () => {
    expect(vatReturnDueDate("2026-11", 15)).toBe("2026-12-15");
    expect(vatReturnDueDate("2026-12", 15)).toBe("2027-01-15");
    expect(vatReturnDueDate("2027-01", 31)).toBe("2027-02-28");
  });

  it("asks for a month and a known format", () => {
    expect(vatReturnExportQuerySchema.parse({ month: "2026-11" }).format).toBe("json");
    expect(vatReturnExportQuerySchema.safeParse({ month: "2026-13" }).success).toBe(false);
    expect(
      register621QuerySchema.safeParse({
        branchId: "01938a3e-5f1c-7a2b-8c3d-4e5f6a7b8c9d",
        from: "2026-11-30",
        to: "2026-11-01",
      }).success,
    ).toBe(false);
  });
});
