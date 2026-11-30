import { describe, expect, it } from "vitest";
import { DEFAULT_CHART_OF_ACCOUNTS, isDebitNormal, SYSTEM_ACCOUNT_KEYS } from "./accounting";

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
