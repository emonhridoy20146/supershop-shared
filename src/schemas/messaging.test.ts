import { describe, expect, it } from "vitest";
import {
  EMAIL_SUBJECTS,
  consentAllows,
  consentPurposeOf,
  maskAddress,
  maskEmail,
  recordConsentBodySchema,
  testMessageBodySchema,
  whatsappTemplateBodySchema,
} from "./messaging";
import { SMS_TEMPLATE_KEYS, unknownSmsPlaceholders } from "./sms";

const at = (minute: number) => new Date(Date.UTC(2026, 11, 7, 10, minute)).toISOString();

describe("consent decisions (CUS-07, D-166)", () => {
  it("defaults to yes for service messages and no for marketing", () => {
    expect(consentAllows([], "fulfilment", "sms")).toBe(true);
    expect(consentAllows([], "marketing", "sms")).toBe(false);
    expect(consentAllows([], "profiling", "email")).toBe(false);
  });

  it("uses the latest record for the channel or for every channel", () => {
    const events = [
      { purpose: "marketing" as const, channel: null, action: "grant" as const, recordedAt: at(1) },
      {
        purpose: "marketing" as const,
        channel: "whatsapp" as const,
        action: "withdraw" as const,
        recordedAt: at(2),
      },
    ];
    expect(consentAllows(events, "marketing", "sms")).toBe(true);
    expect(consentAllows(events, "marketing", "whatsapp")).toBe(false);
    // A later "no" for every channel wins over the earlier channel "yes".
    const withdrawn = [
      {
        purpose: "marketing" as const,
        channel: "sms" as const,
        action: "grant" as const,
        recordedAt: at(1),
      },
      {
        purpose: "marketing" as const,
        channel: null,
        action: "withdraw" as const,
        recordedAt: at(3),
      },
    ];
    expect(consentAllows(withdrawn, "marketing", "sms")).toBe(false);
    // Other purposes do not count.
    expect(consentAllows(events, "fulfilment", "whatsapp")).toBe(true);
  });

  it("maps message purposes to consent purposes", () => {
    expect(consentPurposeOf("otp")).toBeNull();
    expect(consentPurposeOf("transactional")).toBe("fulfilment");
    expect(consentPurposeOf("marketing")).toBe("marketing");
  });

  it("validates consent records", () => {
    const base = {
      id: "01939a2b-7c3d-7e4f-8a5b-6c7d8e9f0a1b",
      customerId: "01939a2b-7c3d-7e4f-8a5b-6c7d8e9f0a1c",
      purpose: "marketing",
      action: "withdraw",
      source: "sms_reply",
    };
    expect(recordConsentBodySchema.parse(base)).toMatchObject({
      channel: null,
      noticeVersion: null,
    });
    expect(recordConsentBodySchema.safeParse({ ...base, purpose: "spam" }).success).toBe(false);
  });
});

describe("messaging helpers", () => {
  it("masks addresses", () => {
    expect(maskEmail("rahim@example.com")).toBe("ra***@example.com");
    expect(maskEmail("a@b.co")).toBe("a***@b.co");
    expect(maskAddress("sms", "01712345678")).not.toContain("2345");
  });

  it("checks test messages by channel", () => {
    expect(
      testMessageBodySchema.safeParse({ channel: "email", to: "nope", text: "x" }).success,
    ).toBe(false);
    expect(
      testMessageBodySchema.safeParse({ channel: "email", to: "a@b.co", text: "x" }).success,
    ).toBe(true);
    expect(testMessageBodySchema.safeParse({ channel: "push", to: "x", text: "x" }).success).toBe(
      false,
    );
  });

  it("checks WhatsApp template names", () => {
    expect(
      whatsappTemplateBodySchema.safeParse({ name: "order_update", language: "en" }).success,
    ).toBe(true);
    expect(
      whatsappTemplateBodySchema.safeParse({ name: "Order Update", language: "en" }).success,
    ).toBe(false);
    expect(whatsappTemplateBodySchema.safeParse({ name: "x", language: "english" }).success).toBe(
      false,
    );
  });

  it("e-mail subjects use only their template's placeholders", () => {
    for (const key of SMS_TEMPLATE_KEYS) {
      expect(unknownSmsPlaceholders(key, EMAIL_SUBJECTS[key])).toEqual([]);
    }
  });
});
