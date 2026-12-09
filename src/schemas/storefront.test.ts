import { describe, expect, it } from "vitest";
import {
  bannerState,
  createBannerBodySchema,
  createDeliverySlotBodySchema,
  createDeliveryZoneBodySchema,
  putFeaturedProductsBodySchema,
  updateDeliverySlotBodySchema,
} from "./storefront";

const branchId = "019a0000-0000-7000-8000-000000000001";
const fileId = "019a0000-0000-7000-8000-000000000002";

describe("delivery zones", () => {
  it("needs an area or a postcode and integer paisa", () => {
    const base = { branchId, name: "Sadar", feePaisa: 5000 };
    expect(
      createDeliveryZoneBodySchema.safeParse({ ...base, areas: [], postcodes: [] }).success,
    ).toBe(false);
    const ok = createDeliveryZoneBodySchema.parse({ ...base, areas: ["Sadar"], postcodes: [] });
    expect(ok.minOrderPaisa).toBe(0);
    expect(
      createDeliveryZoneBodySchema.safeParse({
        ...base,
        feePaisa: 50.5,
        areas: ["A"],
        postcodes: [],
      }).success,
    ).toBe(false);
  });
  it("refuses duplicates in any letter case and bad postcodes", () => {
    const base = { branchId, name: "Z", feePaisa: 0, postcodes: [] };
    expect(
      createDeliveryZoneBodySchema.safeParse({ ...base, areas: ["Ward 1", "ward 1"] }).success,
    ).toBe(false);
    expect(
      createDeliveryZoneBodySchema.safeParse({ ...base, areas: [], postcodes: ["12345"] }).success,
    ).toBe(false);
  });
});

describe("delivery slots", () => {
  it("must end after it starts", () => {
    const base = { branchId, weekday: 1, capacity: 10 };
    expect(
      createDeliverySlotBodySchema.safeParse({ ...base, startTime: "10:00", endTime: "09:00" })
        .success,
    ).toBe(false);
    expect(
      createDeliverySlotBodySchema.parse({ ...base, startTime: "10:00", endTime: "12:00" })
        .cutoffMinutes,
    ).toBe(60);
    expect(
      createDeliverySlotBodySchema.safeParse({
        ...base,
        weekday: 7,
        startTime: "10:00",
        endTime: "12:00",
      }).success,
    ).toBe(false);
    expect(
      updateDeliverySlotBodySchema.safeParse({ startTime: "13:00", endTime: "12:00" }).success,
    ).toBe(false);
  });
});

describe("banners", () => {
  it("accepts storefront paths and https links only", () => {
    const base = { title: "Eid", imageFileId: fileId, placement: "store_home" };
    expect(createBannerBodySchema.safeParse({ ...base, link: "/c/rice" }).success).toBe(true);
    expect(
      createBannerBodySchema.safeParse({ ...base, link: "https://example.com/x" }).success,
    ).toBe(true);
    for (const link of [
      "//evil.example",
      "javascript:alert(1)",
      "http://example.com",
      "/\\evil.example",
      "/c/rice\\..\\x",
      "https://\\evil.example",
      "https://example.com\\@evil.example",
    ]) {
      expect(createBannerBodySchema.safeParse({ ...base, link }).success).toBe(false);
    }
    expect(
      createBannerBodySchema.safeParse({
        ...base,
        startsAt: "2026-12-02T00:00:00Z",
        endsAt: "2026-12-01T00:00:00Z",
      }).success,
    ).toBe(false);
  });
  it("states", () => {
    const now = new Date("2026-12-02T06:00:00Z");
    expect(bannerState({ isActive: false, startsAt: null, endsAt: null }, now)).toBe("inactive");
    expect(
      bannerState({ isActive: true, startsAt: "2026-12-03T00:00:00Z", endsAt: null }, now),
    ).toBe("scheduled");
    expect(
      bannerState({ isActive: true, startsAt: null, endsAt: "2026-12-02T06:00:00Z" }, now),
    ).toBe("ended");
    expect(
      bannerState({ isActive: true, startsAt: "2026-12-01T00:00:00Z", endsAt: null }, now),
    ).toBe("live");
  });
});

describe("featured products", () => {
  it("refuses duplicates", () => {
    expect(putFeaturedProductsBodySchema.safeParse({ productIds: [fileId, fileId] }).success).toBe(
      false,
    );
    expect(putFeaturedProductsBodySchema.safeParse({ productIds: [] }).success).toBe(true);
  });
});
