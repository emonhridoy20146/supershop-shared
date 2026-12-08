import { describe, expect, it } from "vitest";
import { sendStatementLinkBodySchema } from "./credit-repayments";

describe("statement link sent by staff (D-203)", () => {
  it("takes an optional ordered period", () => {
    expect(sendStatementLinkBodySchema.parse({})).toEqual({});
    expect(
      sendStatementLinkBodySchema.safeParse({ from: "2026-12-08", to: "2026-12-01" }).success,
    ).toBe(false);
  });
});
