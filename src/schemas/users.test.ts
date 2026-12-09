import { describe, expect, it } from "vitest";
import { emailSchema, usernameSchema } from "./credentials";
import { createRoleBodySchema, createUserBodySchema, updateUserBodySchema } from "./users";

const ID = "01890a5d-ac96-774b-bcce-b302099a8057";

describe("usernameSchema", () => {
  it("lower-cases and validates", () => {
    expect(usernameSchema.parse(" Karim.H ")).toBe("karim.h");
    for (const bad of [
      "ab",
      "-abc",
      "with space",
      "x".repeat(33),
      "01712345678",
      "+8801712345678",
    ]) {
      expect(usernameSchema.safeParse(bad).success, bad).toBe(false);
    }
  });
});

describe("emailSchema", () => {
  it("lower-cases valid addresses", () => {
    expect(emailSchema.parse(" Owner@Shop.COM.bd ")).toBe("owner@shop.com.bd");
    expect(emailSchema.safeParse("not-an-email").success).toBe(false);
  });
});

describe("createUserBodySchema", () => {
  it("needs a phone or a username, and at least one role", () => {
    const base = { id: ID, name: "Rahim", roleIds: [ID] };
    expect(createUserBodySchema.safeParse(base).success).toBe(false);
    const ok = createUserBodySchema.parse({ ...base, phone: "01712-345678" });
    expect(ok).toMatchObject({ phone: "01712345678", username: null, email: null, branchIds: [] });
    expect(
      createUserBodySchema.safeParse({ ...base, username: "rahim", roleIds: [] }).success,
    ).toBe(false);
  });

  it("rejects duplicates in role and branch lists and weak passwords", () => {
    const base = { id: ID, name: "Rahim", username: "rahim", roleIds: [ID] };
    expect(createUserBodySchema.safeParse({ ...base, roleIds: [ID, ID] }).success).toBe(false);
    expect(createUserBodySchema.safeParse({ ...base, branchIds: [ID, ID] }).success).toBe(false);
    expect(createUserBodySchema.safeParse({ ...base, password: "1234567890" }).success).toBe(false);
  });
});

describe("updateUserBodySchema", () => {
  it("needs at least one change and allows clearing optional fields", () => {
    expect(updateUserBodySchema.safeParse({}).success).toBe(false);
    expect(updateUserBodySchema.parse({ email: null })).toEqual({ email: null });
  });
});

describe("createRoleBodySchema", () => {
  it("accepts catalogue permissions only", () => {
    expect(
      createRoleBodySchema.safeParse({ id: ID, name: "Stock clerk", permissions: ["stock.view"] })
        .success,
    ).toBe(true);
    expect(
      createRoleBodySchema.safeParse({ id: ID, name: "Bad", permissions: ["stock.steal"] }).success,
    ).toBe(false);
  });
});
