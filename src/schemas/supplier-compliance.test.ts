import { describe, expect, it } from "vitest";
import {
  complianceChangesSchema,
  complianceState,
  decideComplianceRequestBodySchema,
  deductionsQuerySchema,
} from "./supplier-compliance";

describe("supplier compliance (SUP-14)", () => {
  it("states each item from its number and expiry", () => {
    expect(complianceState(null, null, "2026-12-03", 30)).toBe("missing");
    expect(complianceState("123456789", null, "2026-12-03", 30)).toBe("no_expiry");
    expect(complianceState("BSTI-1", "2026-12-02", "2026-12-03", 30)).toBe("expired");
    expect(complianceState("BSTI-1", "2027-01-02", "2026-12-03", 30)).toBe("expiring");
    expect(complianceState("BSTI-1", "2027-01-03", "2026-12-03", 30)).toBe("valid");
    expect(complianceState(null, "2027-06-30", "2026-12-03", 30)).toBe("valid");
  });

  it("asks for at least one change and checks BIN and TIN", () => {
    expect(complianceChangesSchema.safeParse({}).success).toBe(false);
    expect(complianceChangesSchema.safeParse({ bin: "12" }).success).toBe(false);
    expect(complianceChangesSchema.parse({ bfsaRegNo: "BFSA-9", bfsaExpiresOn: null })).toEqual({
      bfsaRegNo: "BFSA-9",
      bfsaExpiresOn: null,
    });
    expect(decideComplianceRequestBodySchema.safeParse({ decision: "reject" }).success).toBe(false);
  });

  it("orders the deductions range", () => {
    expect(deductionsQuerySchema.safeParse({ from: "2026-12-03", to: "2026-12-01" }).success).toBe(
      false,
    );
  });
});
