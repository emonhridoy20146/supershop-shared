import { describe, expect, it } from "vitest";
import { CONFLICT_REASONS, ERROR_CODES, ERROR_HTTP_STATUS, isErrorCode } from "./errors";
import { BUSINESS_RULES, isBusinessRule } from "./rules";

describe("business rule names", () => {
  it("use the constant name as the wire value", () => {
    for (const [key, value] of Object.entries(BUSINESS_RULES)) {
      expect(value).toBe(key);
      expect(value).toMatch(/^[A-Z][A-Z0-9_]*$/);
    }
  });

  it("include the rules named in the business rules document", () => {
    for (const rule of ["CREDIT_LIMIT", "CREDIT_OVERDUE", "PERIOD_LOCKED", "PRICE_ABOVE_MRP"]) {
      expect(isBusinessRule(rule), rule).toBe(true);
    }
    expect(isBusinessRule("NOT_A_RULE")).toBe(false);
    expect(isBusinessRule(42)).toBe(false);
  });
});

describe("error codes", () => {
  it("map every code to an HTTP status", () => {
    for (const code of ERROR_CODES) expect(ERROR_HTTP_STATUS[code]).toBeGreaterThanOrEqual(400);
    expect(ERROR_HTTP_STATUS.BUSINESS_RULE).toBe(422);
    expect(ERROR_HTTP_STATUS.VALIDATION_FAILED).toBe(400);
  });

  it("recognise codes and conflict reasons", () => {
    expect(isErrorCode("CONFLICT")).toBe(true);
    expect(isErrorCode("conflict")).toBe(false);
    expect(Object.values(CONFLICT_REASONS)).toContain("STALE");
  });
});
