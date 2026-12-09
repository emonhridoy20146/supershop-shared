import { describe, expect, it } from "vitest";
import { otpRequestBodySchema, otpVerifyBodySchema } from "./auth";
import {
  isCommonPassword,
  isWeakPin,
  PASSWORD_MAX_LENGTH,
  passwordInputSchema,
  passwordSchema,
  pinSchema,
} from "./credentials";

describe("passwordSchema", () => {
  it("accepts a long, uncommon password and keeps spaces", () => {
    expect(passwordSchema.parse("  correct horse battery  ")).toBe("  correct horse battery  ");
  });

  it("enforces the minimum and maximum length", () => {
    expect(passwordSchema.safeParse("short1234").success).toBe(false);
    expect(passwordSchema.safeParse("x".repeat(PASSWORD_MAX_LENGTH + 1)).success).toBe(false);
  });

  it("rejects common and repeated passwords, ignoring case", () => {
    for (const weak of ["1234567890", "Password123", "QWERTYUIOP", "aaaaaaaaaaaa", "Bangladesh1"]) {
      expect(passwordSchema.safeParse(weak).success, weak).toBe(false);
      expect(isCommonPassword(weak)).toBe(true);
    }
  });
});

describe("passwordInputSchema", () => {
  it("only bounds what is typed at login", () => {
    expect(passwordInputSchema.safeParse("x").success).toBe(true);
    expect(passwordInputSchema.safeParse("").success).toBe(false);
  });
});

describe("pinSchema", () => {
  it("accepts 4 to 6 digits", () => {
    for (const pin of ["2580", "73915", "402816"]) expect(pinSchema.parse(pin)).toBe(pin);
  });

  it("rejects other lengths and non-digits", () => {
    for (const pin of ["123", "1234567", "12a4", " 2580"]) {
      expect(pinSchema.safeParse(pin).success, pin).toBe(false);
    }
  });

  it("rejects repeated and straight sequences", () => {
    for (const pin of ["0000", "1111", "1234", "4321", "123456", "987654", "3456"]) {
      expect(isWeakPin(pin), pin).toBe(true);
      expect(pinSchema.safeParse(pin).success, pin).toBe(false);
    }
    expect(isWeakPin("1357")).toBe(false);
    expect(isWeakPin("1212")).toBe(false);
  });
});

describe("auth request schemas", () => {
  it("login trims the identifier and defaults to the web client", async () => {
    const { loginBodySchema } = await import("./auth");
    expect(loginBodySchema.parse({ identifier: " owner ", password: "x" })).toEqual({
      identifier: "owner",
      password: "x",
      client: "web",
      audience: "staff",
    });
    expect(loginBodySchema.safeParse({ identifier: "", password: "x" }).success).toBe(false);
    expect(
      loginBodySchema.safeParse({ identifier: "a", password: "x", role: "owner" }).success,
    ).toBe(false);
  });

  it("password change applies the policy to the new password only", async () => {
    const { changePasswordBodySchema } = await import("./auth");
    expect(
      changePasswordBodySchema.safeParse({ currentPassword: "old", newPassword: "new long phrase" })
        .success,
    ).toBe(true);
    expect(
      changePasswordBodySchema.safeParse({ currentPassword: "old", newPassword: "1234567890" })
        .success,
    ).toBe(false);
  });
});

describe("customer sign-in by SMS code (AUTH-04)", () => {
  it("takes a Bangladeshi mobile number and a 6-digit code", () => {
    expect(otpRequestBodySchema.parse({ phone: "+880 1712-345678" }).phone).toBe("01712345678");
    expect(otpRequestBodySchema.safeParse({ phone: "029123456" }).success).toBe(false);
    expect(otpVerifyBodySchema.parse({ phone: "01712345678", code: "012345" }).client).toBe("web");
    expect(otpVerifyBodySchema.safeParse({ phone: "01712345678", code: "12345" }).success).toBe(
      false,
    );
    expect(
      otpVerifyBodySchema.safeParse({ phone: "01712345678", code: "123456", client: "desktop" })
        .success,
    ).toBe(false);
  });
});
