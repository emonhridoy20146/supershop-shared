import { describe, expect, it } from "vitest";
import {
  createAutomationBodySchema,
  createCampaignBodySchema,
  renderCampaignText,
  unknownPlaceholders,
} from "./campaigns";
import { netPromoterScore, npsBand, feedbackAnswerBodySchema } from "./feedback";

const ID = "01900000-0000-7000-8000-000000000001";

describe("campaign texts (MKT-03, MKT-08)", () => {
  it("fills placeholders and flags unknown ones", () => {
    expect(
      renderCampaignText("Hi {name}, use {coupon}  today", {
        name: "Rahim",
        coupon: "EID-ABCD2345",
      }),
    ).toBe("Hi Rahim, use EID-ABCD2345 today");
    expect(unknownPlaceholders("Hi {name} {nmae}")).toEqual(["nmae"]);
    const base = { id: ID, name: "Eid", segmentId: ID, channel: "sms", text: "Hi {nmae}" };
    expect(createCampaignBodySchema.safeParse(base).success).toBe(false);
  });

  it("asks for {coupon} when a promotion gives personal coupons", () => {
    const base = { id: ID, name: "Eid", segmentId: ID, channel: "sms", promotionId: ID };
    expect(createCampaignBodySchema.safeParse({ ...base, text: "Eid offer!" }).success).toBe(false);
    expect(createCampaignBodySchema.parse({ ...base, text: "Eid offer: {coupon}" })).toMatchObject({
      couponValidDays: 14,
      fallbackToSms: false,
      scheduledAt: null,
    });
    expect(
      createAutomationBodySchema.parse({
        id: ID,
        name: "Welcome",
        trigger: "first_purchase",
        channel: "sms",
        text: "Welcome {name}",
      }),
    ).toMatchObject({ isActive: false, delay: 1, segmentId: null });
  });
});

describe("NPS (MKT-10)", () => {
  it("bands scores and rounds the score half up", () => {
    expect([0, 6, 7, 8, 9, 10].map(npsBand)).toEqual([
      "detractor",
      "detractor",
      "passive",
      "passive",
      "promoter",
      "promoter",
    ]);
    expect(netPromoterScore(0, 0, 0)).toBeNull();
    expect(netPromoterScore(2, 1, 3)).toBe(33);
    expect(netPromoterScore(1, 2, 3)).toBe(-33);
    expect(netPromoterScore(1, 0, 8)).toBe(13);
    expect(netPromoterScore(3, 0, 3)).toBe(100);
  });

  it("needs an answer", () => {
    expect(feedbackAnswerBodySchema.safeParse({}).success).toBe(false);
    expect(feedbackAnswerBodySchema.parse({ nps: 9 })).toEqual({
      nps: 9,
      rating: null,
      comment: null,
    });
  });
});
