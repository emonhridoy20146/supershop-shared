import { describe, expect, it } from "vitest";
import {
  renderSmsTemplate,
  SMS_TEMPLATE_KEYS,
  SMS_TEMPLATES,
  smsPlaceholdersOf,
  smsSegments,
  unknownSmsPlaceholders,
  updateSmsTemplateBodySchema,
} from "./sms";

describe("SMS templates (NTF-02)", () => {
  it("defaults use only their own placeholders", () => {
    for (const key of SMS_TEMPLATE_KEYS) {
      expect(unknownSmsPlaceholders(key, SMS_TEMPLATES[key].defaultBody)).toEqual([]);
    }
  });

  it("fills in values and finds unknown placeholders", () => {
    expect(smsPlaceholdersOf("{code} and {code} for {shop}")).toEqual(["code", "shop"]);
    expect(
      renderSmsTemplate("{code} is your {shop}  code", { code: "123456", shop: "Bazar" }),
    ).toBe("123456 is your Bazar code");
    expect(renderSmsTemplate("Hi {name}!", {})).toBe("Hi !");
    expect(unknownSmsPlaceholders("otp", "{code} {password}")).toEqual(["password"]);
    expect(updateSmsTemplateBodySchema.safeParse({ body: null }).success).toBe(true);
    expect(updateSmsTemplateBodySchema.safeParse({ body: " " }).success).toBe(false);
  });
});

describe("SMS parts (NTF-04)", () => {
  it("counts plain text in 160/153 and Unicode in 70/67", () => {
    expect(smsSegments("a".repeat(160))).toBe(1);
    expect(smsSegments("a".repeat(161))).toBe(2);
    expect(smsSegments("a".repeat(306))).toBe(2);
    expect(smsSegments("a".repeat(307))).toBe(3);
    // Extension characters take two places.
    expect(smsSegments("€".repeat(80))).toBe(1);
    expect(smsSegments("€".repeat(81))).toBe(2);
    // Taka sign and Bangla are Unicode.
    expect(smsSegments("৳".repeat(70))).toBe(1);
    expect(smsSegments("৳".repeat(71))).toBe(2);
    expect(smsSegments(`Total ৳${"a".repeat(130)}`)).toBe(3);
  });
});

describe("SMS routes (NTF-05)", () => {
  it("sends codes and transactional messages masked, promotions non-masked", async () => {
    const { smsRouteFor } = await import("./sms");
    expect(smsRouteFor("otp")).toBe("masking");
    expect(smsRouteFor("transactional")).toBe("masking");
    expect(smsRouteFor("marketing")).toBe("non_masking");
  });
});
