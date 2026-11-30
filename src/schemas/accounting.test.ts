import { describe, expect, it } from "vitest";
import {
  CASH_ACCOUNT_TYPES,
  cashAccountNeedsBranch,
  createCashAccountBodySchema,
  createCashTransferBodySchema,
  createChequeBodySchema,
  createExpenseBodySchema,
  createJournalEntryBodySchema,
  recurringDueDates,
  MFS_VERIFY_METHODS,
  createSupplierPaymentBodySchema,
  DEFAULT_CHART_OF_ACCOUNTS,
  isDebitNormal,
  payableAgeingBucket,
  SUPPLIER_PAYMENT_ACCOUNT_TYPES,
  SUPPLIER_PAYMENT_METHODS,
  SYSTEM_ACCOUNT_KEYS,
} from "./accounting";

describe("default chart of accounts (ACC-01)", () => {
  it("has one account per system key, with unique codes", () => {
    const keys = DEFAULT_CHART_OF_ACCOUNTS.map((account) => account.systemKey);
    expect([...keys].sort()).toEqual([...SYSTEM_ACCOUNT_KEYS].sort());
    const codes = DEFAULT_CHART_OF_ACCOUNTS.map((account) => account.code);
    expect(new Set(codes).size).toBe(codes.length);
    expect(codes.every((code) => /^[0-9]{3,8}$/.test(code))).toBe(true);
  });

  it("knows which classes are debit-normal", () => {
    expect(isDebitNormal("asset")).toBe(true);
    expect(isDebitNormal("expense")).toBe(true);
    expect(isDebitNormal("income")).toBe(false);
    expect(isDebitNormal("liability")).toBe(false);
    expect(isDebitNormal("equity")).toBe(false);
  });
});

const ID = "01938a3e-5f1c-7a2b-8c3d-4e5f6a7b8c9d";
const ID2 = "01938a3e-5f1c-7a2b-8c3d-4e5f6a7b8c9e";

describe("supplier payments (PAY-01)", () => {
  const base = {
    id: ID,
    supplierId: ID,
    cashAccountId: ID,
    amountPaisa: 10_000,
  };

  it("maps every method to cash account types", () => {
    for (const method of SUPPLIER_PAYMENT_METHODS) {
      expect(SUPPLIER_PAYMENT_ACCOUNT_TYPES[method].length).toBeGreaterThan(0);
      for (const type of SUPPLIER_PAYMENT_ACCOUNT_TYPES[method]) {
        expect(CASH_ACCOUNT_TYPES).toContain(type);
      }
    }
  });

  it("asks for cheque details exactly for cheques and a reference for bank and wallet", () => {
    expect(createSupplierPaymentBodySchema.safeParse({ ...base, method: "cash" }).success).toBe(
      true,
    );
    expect(createSupplierPaymentBodySchema.safeParse({ ...base, method: "cheque" }).success).toBe(
      false,
    );
    expect(
      createSupplierPaymentBodySchema.safeParse({
        ...base,
        method: "cheque",
        cheque: { bank: "Sonali Bank", number: "0012345", dueDate: "2026-12-05" },
      }).success,
    ).toBe(true);
    expect(
      createSupplierPaymentBodySchema.safeParse({
        ...base,
        method: "cash",
        cheque: { bank: "Sonali Bank", number: "0012345", dueDate: "2026-12-05" },
      }).success,
    ).toBe(false);
    expect(createSupplierPaymentBodySchema.safeParse({ ...base, method: "bank" }).success).toBe(
      false,
    );
    expect(
      createSupplierPaymentBodySchema.safeParse({ ...base, method: "mfs", reference: "TRX99" })
        .success,
    ).toBe(true);
  });

  it("allocates each bill once, in whole positive paisa", () => {
    const allocation = { goodsReceiptId: ID2, amountPaisa: 5_000 };
    expect(
      createSupplierPaymentBodySchema.safeParse({
        ...base,
        method: "cash",
        allocations: [allocation, allocation],
      }).success,
    ).toBe(false);
    expect(
      createSupplierPaymentBodySchema.safeParse({
        ...base,
        method: "cash",
        allocations: [{ goodsReceiptId: ID2, amountPaisa: 0.5 }],
      }).success,
    ).toBe(false);
  });
});

describe("payables (PAY-02)", () => {
  it("buckets days past due", () => {
    expect(payableAgeingBucket(-3)).toBe("notDue");
    expect(payableAgeingBucket(0)).toBe("notDue");
    expect(payableAgeingBucket(1)).toBe("d1to30");
    expect(payableAgeingBucket(30)).toBe("d1to30");
    expect(payableAgeingBucket(31)).toBe("d31to60");
    expect(payableAgeingBucket(61)).toBe("d61to90");
    expect(payableAgeingBucket(91)).toBe("over90");
  });
});

describe("cheques (PAY-06)", () => {
  const cheque = {
    id: ID,
    direction: "received",
    partyType: "customer",
    partyId: ID2,
    partyName: "Rahim Traders",
    bank: "Dutch-Bangla Bank",
    number: "7788990",
    amountPaisa: 250_000,
    issueDate: "2026-11-30",
    dueDate: "2026-12-10",
  };

  it("needs a party unless it is 'other', and a due date on or after the issue date", () => {
    expect(createChequeBodySchema.safeParse(cheque).success).toBe(true);
    expect(createChequeBodySchema.safeParse({ ...cheque, partyId: null }).success).toBe(false);
    expect(
      createChequeBodySchema.safeParse({ ...cheque, partyType: "other", partyId: null }).success,
    ).toBe(true);
    expect(createChequeBodySchema.safeParse({ ...cheque, dueDate: "2026-11-29" }).success).toBe(
      false,
    );
  });
});

describe("cash accounts and transfers (PAY-03, PAY-04, PAY-05)", () => {
  it("adds banks and wallets, asking banks for their bank", () => {
    expect(cashAccountNeedsBranch("till")).toBe(true);
    expect(cashAccountNeedsBranch("bank")).toBe(false);
    const base = { id: ID, name: "Main", branchId: null };
    expect(createCashAccountBodySchema.safeParse({ ...base, type: "safe" }).success).toBe(false);
    expect(createCashAccountBodySchema.safeParse({ ...base, type: "mfs" }).success).toBe(true);
    expect(createCashAccountBodySchema.safeParse({ ...base, type: "bank" }).success).toBe(false);
    expect(
      createCashAccountBodySchema.safeParse({ ...base, type: "bank", bankName: "Sonali Bank" })
        .success,
    ).toBe(true);
    expect(
      createCashAccountBodySchema.safeParse({ ...base, type: "mfs", openingBalancePaisa: -1 })
        .success,
    ).toBe(false);
  });

  it("moves money between two different accounts", () => {
    const body = { id: ID, fromAccountId: ID, toAccountId: ID2, amountPaisa: 100 };
    expect(createCashTransferBodySchema.safeParse(body).success).toBe(true);
    expect(createCashTransferBodySchema.safeParse({ ...body, toAccountId: ID }).success).toBe(
      false,
    );
  });

  it("verifies wallets and Bangla QR", () => {
    expect(MFS_VERIFY_METHODS).toEqual(["bkash", "nagad", "rocket", "bangla_qr"]);
  });
});

describe("expenses and journals (ACC-03, ACC-05, ACC-08)", () => {
  it("names the staff member exactly for salaries and advances", () => {
    const base = { id: ID, categoryId: ID, amountPaisa: 1000, cashAccountId: ID };
    expect(createExpenseBodySchema.safeParse(base).success).toBe(true);
    expect(createExpenseBodySchema.safeParse({ ...base, kind: "salary" }).success).toBe(false);
    expect(
      createExpenseBodySchema.safeParse({ ...base, kind: "salary", staffUserId: ID2 }).success,
    ).toBe(true);
    expect(createExpenseBodySchema.safeParse({ ...base, staffUserId: ID2 }).success).toBe(false);
  });

  it("generates each month's due date once, from creation or the last run", () => {
    expect(
      recurringDueDates({
        dayOfMonth: 5,
        createdOn: "2026-09-10",
        lastGeneratedOn: null,
        today: "2026-11-30",
      }),
    ).toEqual(["2026-10-05", "2026-11-05"]);
    expect(
      recurringDueDates({
        dayOfMonth: 28,
        createdOn: "2026-01-01",
        lastGeneratedOn: "2026-11-28",
        today: "2027-01-28",
      }),
    ).toEqual(["2026-12-28", "2027-01-28"]);
    expect(
      recurringDueDates({
        dayOfMonth: 1,
        createdOn: "2026-11-01",
        lastGeneratedOn: null,
        today: "2026-11-01",
      }),
    ).toEqual(["2026-11-01"]);
  });

  it("balances manual journals and keeps each line to one side", () => {
    const entry = {
      id: ID,
      businessDate: "2026-11-30",
      branchId: null,
      memo: "Depreciation",
      lines: [
        { accountId: ID, debitPaisa: 500 },
        { accountId: ID2, creditPaisa: 500 },
      ],
    };
    expect(createJournalEntryBodySchema.safeParse(entry).success).toBe(true);
    expect(
      createJournalEntryBodySchema.safeParse({
        ...entry,
        lines: [
          { accountId: ID, debitPaisa: 500 },
          { accountId: ID2, creditPaisa: 499 },
        ],
      }).success,
    ).toBe(false);
    expect(
      createJournalEntryBodySchema.safeParse({
        ...entry,
        lines: [{ accountId: ID, debitPaisa: 500, creditPaisa: 500 }, { accountId: ID2 }],
      }).success,
    ).toBe(false);
  });
});
