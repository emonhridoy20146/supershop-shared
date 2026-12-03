import { describe, expect, it } from "vitest";
import { createLegalEntityBodySchema, updateLegalEntityBodySchema } from "./org";

const id = "01a2393f-1cc8-73bf-b62c-26a08c57c44b";

describe("legal entities (ORG-13)", () => {
  it("normalises the code and BIN and defaults the rest", () => {
    expect(
      createLegalEntityBodySchema.parse({
        id,
        code: "fd1",
        name: "SuperShop Foods",
        bin: "000-123-456",
      }),
    ).toEqual({
      id,
      code: "FD1",
      name: "SuperShop Foods",
      legalName: null,
      bin: "000123456",
      tin: null,
      tradeLicenceNo: null,
      address: null,
      phone: null,
      vatRegistered: false,
    });
  });

  it("refuses a bad BIN or an empty change", () => {
    expect(
      createLegalEntityBodySchema.safeParse({ id, code: "FD", name: "X", bin: "12345" }).success,
    ).toBe(false);
    expect(updateLegalEntityBodySchema.safeParse({}).success).toBe(false);
    expect(updateLegalEntityBodySchema.safeParse({ isActive: false }).success).toBe(true);
  });
});
