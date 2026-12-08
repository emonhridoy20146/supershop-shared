import { describe, expect, it } from "vitest";
import {
  createInvestorBodySchema,
  createInvestorChargeBodySchema,
  createInvestorStoreBodySchema,
  investorShareOf,
  updateInvestorStoreBodySchema,
} from "./investors";

const id = "01890a5d-ac96-774b-bcce-b302099a8057";

describe("investor stores (FRN-01…04)", () => {
  it("shares gross profit half-up and nothing of a loss", () => {
    expect(investorShareOf(1_000_000, 4000)).toBe(400_000);
    expect(investorShareOf(3, 5000)).toBe(2);
    expect(investorShareOf(1, 4999)).toBe(0);
    expect(investorShareOf(0, 5000)).toBe(0);
    expect(investorShareOf(-500_000, 5000)).toBe(0);
  });

  it("upper-cases the investor code and needs a phone", () => {
    expect(
      createInvestorBodySchema.parse({ id, code: "inv-7", name: "Karim", phone: "01711000000" }),
    ).toMatchObject({ code: "INV-7", email: null, bankAccountNo: null });
    expect(createInvestorBodySchema.safeParse({ id, code: "X", name: "Karim" }).success).toBe(
      false,
    );
  });

  it("checks agreement dates and share", () => {
    const base = {
      id,
      investorId: id,
      branchId: id,
      startsOn: "2026-01-01",
      investedPaisa: 500_000_000,
      profitShareBp: 4000,
      agreementRef: "AGR-1",
    };
    expect(createInvestorStoreBodySchema.parse(base)).toMatchObject({
      endsOn: null,
      monthlyRentPaisa: null,
    });
    expect(createInvestorStoreBodySchema.safeParse({ ...base, endsOn: "2025-12-31" }).success).toBe(
      false,
    );
    expect(createInvestorStoreBodySchema.safeParse({ ...base, profitShareBp: 0 }).success).toBe(
      false,
    );
    expect(updateInvestorStoreBodySchema.safeParse({}).success).toBe(false);
  });

  it("needs a positive charge", () => {
    const charge = {
      id,
      investorStoreId: id,
      kind: "electricity",
      chargedOn: "2026-02-01",
      description: "DESCO bill January",
    };
    expect(createInvestorChargeBodySchema.safeParse({ ...charge, amountPaisa: 0 }).success).toBe(
      false,
    );
    expect(
      createInvestorChargeBodySchema.parse({ ...charge, amountPaisa: 1_250_000 }),
    ).toMatchObject({ expenseId: null, fileIds: [] });
  });
});
