import { describe, expect, it } from "vitest";
import {
  createWithholdingRuleBodySchema,
  withholdingDepositDue,
  withholdingRateBp,
  budgetVariance,
  capitalisedShare,
  createCostCentreBodySchema,
  pettyCashEntryBodySchema,
  setBudgetsBodySchema,
  createFixedAssetBodySchema,
  createLandedCostBodySchema,
  createLoanBodySchema,
  daysBetween,
  depreciationThrough,
  disposeFixedAssetBodySchema,
  importBankStatementBodySchema,
  loanEmi,
  loanSchedule,
  monthsInclusive,
  parseStatementAmount,
  parseStatementDate,
  previewLandedCostBodySchema,
  rankBankCandidates,
} from "./finance";

const ID = "0194f1c2-7a3b-7c00-8000-000000000001";
const ID2 = "0194f1c2-7a3b-7c00-8000-000000000002";

describe("landed cost (FIN-01)", () => {
  it("capitalises the share still on hand and expenses the rest", () => {
    expect(capitalisedShare(10_000, 10_000, 10_000)).toEqual({
      capitalisedPaisa: 10_000,
      expensedPaisa: 0,
    });
    // More on hand than this receipt brought: only the receipt's units count.
    expect(capitalisedShare(10_000, 10_000, 25_000)).toEqual({
      capitalisedPaisa: 10_000,
      expensedPaisa: 0,
    });
    // 3 of 7 left: ৳42.857… rounds half up to ৳42.86.
    expect(capitalisedShare(10_000, 7000, 3000)).toEqual({
      capitalisedPaisa: 4286,
      expensedPaisa: 5714,
    });
    expect(capitalisedShare(10_000, 7000, 0)).toEqual({
      capitalisedPaisa: 0,
      expensedPaisa: 10_000,
    });
    expect(capitalisedShare(10_000, 7000, -2000)).toEqual({
      capitalisedPaisa: 0,
      expensedPaisa: 10_000,
    });
  });

  it("takes a positive amount, a supplier and each weighed line once", () => {
    const body = {
      id: ID,
      goodsReceiptId: ID,
      type: "freight",
      basis: "weight",
      amountPaisa: 120_000,
      supplierId: ID2,
      weights: [{ goodsReceiptItemId: ID, weightMilli: 25_000_000 }],
    };
    expect(createLandedCostBodySchema.parse(body)).toMatchObject({ reference: null });
    expect(createLandedCostBodySchema.safeParse({ ...body, amountPaisa: 0 }).success).toBe(false);
    expect(createLandedCostBodySchema.safeParse({ ...body, supplierId: undefined }).success).toBe(
      false,
    );
    expect(
      previewLandedCostBodySchema.safeParse({
        goodsReceiptId: ID,
        type: "labour",
        basis: "qty",
        amountPaisa: 500,
        weights: [
          { goodsReceiptItemId: ID, weightMilli: 1 },
          { goodsReceiptItemId: ID, weightMilli: 2 },
        ],
      }).success,
    ).toBe(false);
  });
});

describe("depreciation (FIN-02, FIN-14)", () => {
  const van = {
    basisPaisa: 1_200_000,
    salvagePaisa: 200_000,
    method: "straight_line" as const,
    lifeMonths: 36,
    rateBp: null,
    startMonth: "2026-01",
  };

  it("spreads cost less salvage evenly and lands exactly on salvage", () => {
    expect(monthsInclusive("2026-01", "2026-03")).toBe(3);
    expect(monthsInclusive("2026-11", "2027-02")).toBe(4);
    expect(depreciationThrough(van, "2025-12")).toBe(0);
    // ৳10,000 over 36 months: ৳277.78 a month.
    expect(depreciationThrough(van, "2026-01")).toBe(27_778);
    expect(depreciationThrough(van, "2026-12")).toBe(333_333);
    expect(depreciationThrough(van, "2028-12")).toBe(1_000_000);
    expect(depreciationThrough(van, "2031-06")).toBe(1_000_000);
  });

  it("takes rate ÷ 12 of the book value each month on reducing balance", () => {
    const fridge = {
      basisPaisa: 100_000,
      salvagePaisa: 0,
      method: "reducing_balance" as const,
      lifeMonths: null,
      rateBp: 2400,
      startMonth: "2026-01",
    };
    // 2 % a month: ৳20.00, then ৳19.60.
    expect(depreciationThrough(fridge, "2026-01")).toBe(2000);
    expect(depreciationThrough(fridge, "2026-02")).toBe(3960);
    expect(depreciationThrough({ ...fridge, salvagePaisa: 99_000 }, "2026-12")).toBe(1000);
  });

  it("depreciates the tax book by rate on the capped cost", () => {
    // A ৳40 lakh car capped at ৳25 lakh, 20 % a year straight line: ৳41,666.67 a month.
    const tax = {
      basisPaisa: 250_000_000,
      salvagePaisa: 0,
      method: "straight_line" as const,
      lifeMonths: null,
      rateBp: 2000,
      startMonth: "2026-07",
    };
    expect(depreciationThrough(tax, "2026-07")).toBe(4_166_667);
    expect(depreciationThrough(tax, "2031-06")).toBe(250_000_000);
    expect(depreciationThrough(tax, "2035-06")).toBe(250_000_000);
  });
});

describe("loan schedule (FIN-09)", () => {
  it("repays equal principal with a month's interest on the balance", () => {
    const rows = loanSchedule({
      principalPaisa: 100_000,
      rateBp: 1200,
      termMonths: 3,
      startOn: "2026-01-31",
    });
    expect(rows).toEqual([
      { installmentNo: 1, dueOn: "2026-02-28", principalPaisa: 33_334, interestPaisa: 1000 },
      { installmentNo: 2, dueOn: "2026-03-31", principalPaisa: 33_333, interestPaisa: 667 },
      { installmentNo: 3, dueOn: "2026-04-30", principalPaisa: 33_333, interestPaisa: 333 },
    ]);
    expect(
      loanSchedule({ principalPaisa: 50_000, rateBp: 0, termMonths: 2, startOn: "2026-05-10" }),
    ).toEqual([
      { installmentNo: 1, dueOn: "2026-06-10", principalPaisa: 25_000, interestPaisa: 0 },
      { installmentNo: 2, dueOn: "2026-07-10", principalPaisa: 25_000, interestPaisa: 0 },
    ]);
  });

  it("repays an EMI loan with the same payment each month (D-159, Q-FIN1)", () => {
    // ৳1,000 at 12 % a year over 3 months: r = 1 %, EMI = ৳340.02.
    expect(loanEmi({ principalPaisa: 100_000, rateBp: 1200, termMonths: 3 })).toBe(34_002);
    const rows = loanSchedule({
      principalPaisa: 100_000,
      rateBp: 1200,
      termMonths: 3,
      startOn: "2026-01-31",
      method: "emi",
    });
    expect(rows).toEqual([
      { installmentNo: 1, dueOn: "2026-02-28", principalPaisa: 33_002, interestPaisa: 1000 },
      { installmentNo: 2, dueOn: "2026-03-31", principalPaisa: 33_332, interestPaisa: 670 },
      { installmentNo: 3, dueOn: "2026-04-30", principalPaisa: 33_666, interestPaisa: 337 },
    ]);
    expect(rows.reduce((sum, row) => sum + row.principalPaisa, 0)).toBe(100_000);
    // Interest-free: equal parts (half up), the last clears the rest.
    expect(
      loanSchedule({
        principalPaisa: 100_000,
        rateBp: 0,
        termMonths: 3,
        startOn: "2026-01-31",
        method: "emi",
      }).map((row) => row.principalPaisa),
    ).toEqual([33_333, 33_333, 33_334]);
    // A 20-year loan stays exact.
    const long = loanSchedule({
      principalPaisa: 500_000_000,
      rateBp: 950,
      termMonths: 240,
      startOn: "2026-01-01",
      method: "emi",
    });
    expect(long.reduce((sum, row) => sum + row.principalPaisa, 0)).toBe(500_000_000);
  });

  it("checks asset and loan requests", () => {
    const asset = {
      id: ID,
      code: "FA-001",
      name: "Delivery van",
      category: "Vehicles",
      branchId: ID,
      acquiredOn: "2026-01-15",
      costPaisa: 1_200_000,
      method: "straight_line",
      lifeMonths: 36,
      funding: { source: "capital" },
    };
    expect(createFixedAssetBodySchema.parse(asset)).toMatchObject({
      salvagePaisa: 0,
      rateBp: null,
    });
    expect(
      createFixedAssetBodySchema.safeParse({ ...asset, method: "reducing_balance" }).success,
    ).toBe(false);
    expect(createFixedAssetBodySchema.safeParse({ ...asset, taxRateBp: 2000 }).success).toBe(false);
    expect(
      disposeFixedAssetBodySchema.safeParse({
        status: "disposed",
        disposedOn: "2026-06-01",
        proceedsPaisa: 500,
        reason: "Sold",
      }).success,
    ).toBe(false);
    expect(
      createLoanBodySchema.safeParse({
        id: ID,
        code: "LN-1",
        type: "bank_loan",
        lender: "Sonali Bank",
        principalPaisa: 100_000,
        rateBp: 900,
        startOn: "2026-01-01",
        termMonths: 12,
        cashAccountId: ID2,
      }).success,
    ).toBe(true);
  });
});

describe("bank statements (FIN-03)", () => {
  it("reads the dates banks print, day first", () => {
    expect(parseStatementDate("2026-11-05")).toBe("2026-11-05");
    expect(parseStatementDate("05/11/2026")).toBe("2026-11-05");
    expect(parseStatementDate("5.11.2026")).toBe("2026-11-05");
    expect(parseStatementDate("05-Nov-2026")).toBe("2026-11-05");
    expect(parseStatementDate("5 November 2026")).toBe("2026-11-05");
    expect(parseStatementDate("31/02/2026")).toBeNull();
    expect(parseStatementDate("11/2026")).toBeNull();
    expect(parseStatementDate("05-Xyz-2026")).toBeNull();
  });

  it("reads amounts with grouping, brackets and Dr/Cr", () => {
    expect(parseStatementAmount("1,25,000.50")).toBe(12_500_050);
    expect(parseStatementAmount("(500.00)")).toBe(-50_000);
    expect(parseStatementAmount("500 Dr")).toBe(-50_000);
    expect(parseStatementAmount("BDT 75.5 Cr")).toBe(7550);
    expect(parseStatementAmount("")).toBeNull();
    expect(parseStatementAmount("-")).toBeNull();
    expect(() => parseStatementAmount("12.345")).toThrow();
  });

  it("matches the same amount in the window, the reference first, then the nearest day", () => {
    expect(daysBetween("2026-11-28", "2026-12-02")).toBe(4);
    const candidates = [
      { journalLineId: "a", businessDate: "2026-11-01", amountPaisa: -50_000, text: "Rent" },
      { journalLineId: "b", businessDate: "2026-11-04", amountPaisa: -50_000, text: "Supplier" },
      { journalLineId: "c", businessDate: "2026-11-09", amountPaisa: -50_000, text: "Chq 004512" },
      { journalLineId: "d", businessDate: "2026-11-05", amountPaisa: -40_000, text: "Chq 004512" },
      { journalLineId: "e", businessDate: "2026-12-30", amountPaisa: -50_000, text: "Late" },
    ];
    const line = { valueDate: "2026-11-05", amountPaisa: -50_000, reference: "004512" };
    expect(rankBankCandidates(line, candidates, 7).map((c) => c.journalLineId)).toEqual([
      "c",
      "b",
      "a",
    ]);
    expect(
      rankBankCandidates({ ...line, reference: null }, candidates, 2).map((c) => c.journalLineId),
    ).toEqual(["b"]);
  });

  it("takes opening and closing as whole paisa from the upload form", () => {
    expect(
      importBankStatementBodySchema.parse({ cashAccountId: ID, openingPaisa: "-1500" }),
    ).toEqual({ cashAccountId: ID, openingPaisa: -1500 });
    expect(
      importBankStatementBodySchema.safeParse({ cashAccountId: ID, closingPaisa: "12.5" }).success,
    ).toBe(false);
  });
});

describe("budgets, cost centres and petty cash (FIN-04, 05, 11)", () => {
  it("calls income above and expense below budget favourable", () => {
    expect(budgetVariance("income", 100_000, 120_000)).toEqual({
      variancePaisa: 20_000,
      usedBp: 12_000,
    });
    expect(budgetVariance("expense", 100_000, 120_000)).toEqual({
      variancePaisa: -20_000,
      usedBp: 12_000,
    });
    expect(budgetVariance("expense", 30_000, 10_000)).toEqual({
      variancePaisa: 20_000,
      usedBp: 3333,
    });
    expect(budgetVariance("expense", 0, 500)).toEqual({ variancePaisa: -500, usedBp: null });
  });

  it("checks codes, budget rows and petty cash entries", () => {
    expect(createCostCentreBodySchema.parse({ id: ID, code: "ops-1", name: "Operations" })).toEqual(
      {
        id: ID,
        code: "OPS-1",
        name: "Operations",
        branchId: null,
      },
    );
    expect(createCostCentreBodySchema.safeParse({ id: ID, code: "O", name: "X" }).success).toBe(
      false,
    );
    const row = { accountId: ID, month: 7, amountPaisa: 5000 };
    expect(setBudgetsBodySchema.safeParse({ fiscalYear: 2026, rows: [row, row] }).success).toBe(
      false,
    );
    expect(
      setBudgetsBodySchema.safeParse({ fiscalYear: 2026, rows: [row, { ...row, month: 8 }] })
        .success,
    ).toBe(true);
    expect(
      pettyCashEntryBodySchema.parse({ id: ID, type: "top_up", sourceCashAccountId: ID2 }),
    ).toEqual({ id: ID, type: "top_up", sourceCashAccountId: ID2 });
    expect(
      pettyCashEntryBodySchema.safeParse({ id: ID, type: "spend", amountPaisa: 500, accountId: ID })
        .success,
    ).toBe(false);
  });
});

describe("withholding at source (FIN-08, FIN-18)", () => {
  const vds = { type: "vds" as const, rateBp: 500, higherRateBp: 750 };
  it("takes the higher rate without the right identity or outside a bank", () => {
    const fine = { supplierHasBin: true, supplierHasTin: false, viaBank: true };
    expect(withholdingRateBp(vds, fine)).toBe(500);
    expect(withholdingRateBp(vds, { ...fine, supplierHasBin: false })).toBe(750);
    expect(withholdingRateBp(vds, { ...fine, viaBank: false })).toBe(750);
    expect(withholdingRateBp({ ...vds, type: "tds" }, fine)).toBe(750);
    expect(withholdingRateBp({ ...vds, higherRateBp: null }, { ...fine, viaBank: false })).toBe(
      500,
    );
  });

  it("takes the higher TDS rate when the supplier has no PSR (FIN-18)", () => {
    const tds = { type: "tds" as const, rateBp: 300, higherRateBp: 450 };
    const withTin = { supplierHasBin: false, supplierHasTin: true, viaBank: true };
    expect(withholdingRateBp(tds, withTin)).toBe(300);
    expect(withholdingRateBp(tds, { ...withTin, supplierHasPsr: true })).toBe(300);
    expect(withholdingRateBp(tds, { ...withTin, supplierHasPsr: false })).toBe(450);
    // VDS does not look at the PSR.
    expect(
      withholdingRateBp(
        { ...tds, type: "vds" },
        { ...withTin, supplierHasBin: true, supplierHasPsr: false },
      ),
    ).toBe(300);
  });

  it("is due by the 15th of the next month", () => {
    expect(withholdingDepositDue("2026-11-30")).toBe("2026-12-15");
    expect(withholdingDepositDue("2026-12-01")).toBe("2027-01-15");
  });

  it("checks rules", () => {
    const rule = {
      id: ID,
      type: "vds",
      name: "Transport VDS",
      rateBp: 1000,
      appliesTo: { scope: "suppliers", supplierIds: [ID2] },
      validFrom: "2026-07-01",
    };
    expect(createWithholdingRuleBodySchema.parse(rule)).toMatchObject({
      higherRateBp: null,
      thresholdPaisa: 0,
    });
    expect(createWithholdingRuleBodySchema.safeParse({ ...rule, higherRateBp: 500 }).success).toBe(
      false,
    );
    expect(
      createWithholdingRuleBodySchema.safeParse({
        ...rule,
        appliesTo: { scope: "suppliers", supplierIds: [] },
      }).success,
    ).toBe(false);
  });
});
