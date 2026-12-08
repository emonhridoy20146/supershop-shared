import { describe, expect, it } from "vitest";
import { paisa } from "../money";
import {
  adBookingIssues,
  adChargePaisa,
  adPerformanceQuerySchema,
  adUnitOf,
  adUnitsWithinBudget,
  createAdBillBodySchema,
  createAdBookingBodySchema,
  recordAdClicksBodySchema,
  updateAdBookingBodySchema,
} from "./retail-media";

const ID = (n: number) => `0190f0e0-0000-7000-8000-${String(n).padStart(12, "0")}`;

const display = {
  id: ID(1),
  supplierId: ID(2),
  branchId: ID(7),
  name: "Winter tea on the counters",
  placement: "customer_display",
  startsOn: "2026-12-10",
  endsOn: "2026-12-31",
  pricing: "flat",
  amountPaisa: 5_000_000,
  creatives: [{ id: ID(3), fileId: ID(4), durationSeconds: 10 }],
};

const sponsored = {
  id: ID(5),
  supplierId: ID(2),
  branchId: ID(7),
  name: "Rice in search",
  placement: "sponsored_product",
  startsOn: "2026-12-10",
  endsOn: "2026-12-31",
  pricing: "per_thousand",
  amountPaisa: 1_000_000,
  ratePerThousandPaisa: 20_000,
  productIds: [ID(6)],
  slots: ["search", "home"],
  keywords: ["Rice", "chal"],
};

describe("createAdBookingBodySchema", () => {
  it("fills the defaults of a display booking", () => {
    const body = createAdBookingBodySchema.parse(display);
    expect(body.branchIds).toEqual([]);
    expect(body.priority).toBe(50);
    expect(body.ratePerThousandPaisa).toBeNull();
    expect(body.creatives[0]?.title).toBeNull();
  });

  it("lower-cases search words of a sponsored booking", () => {
    expect(createAdBookingBodySchema.parse(sponsored).keywords).toEqual(["rice", "chal"]);
  });

  it("rejects an end before the start", () => {
    const result = createAdBookingBodySchema.safeParse({ ...display, endsOn: "2026-12-01" });
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path.join("."))).toContain("endsOn");
  });

  it("needs a rate for per-thousand pricing and none for a fixed fee", () => {
    const noRate = createAdBookingBodySchema.safeParse({
      ...sponsored,
      ratePerThousandPaisa: null,
    });
    expect(noRate.error?.issues.map((issue) => issue.path.join("."))).toContain(
      "ratePerThousandPaisa",
    );
    const flatRate = createAdBookingBodySchema.safeParse({ ...display, ratePerThousandPaisa: 100 });
    expect(flatRate.success).toBe(false);
  });

  it("keeps pictures and products to their placements", () => {
    const paths = (value: unknown) =>
      createAdBookingBodySchema.safeParse(value).error?.issues.map((issue) => issue.path.join("."));
    expect(paths({ ...display, creatives: [] })).toContain("creatives");
    expect(paths({ ...display, productIds: [ID(6)] })).toContain("productIds");
    expect(paths({ ...display, slots: ["home"] })).toContain("slots");
    expect(paths({ ...sponsored, productIds: [] })).toContain("productIds");
    expect(paths({ ...sponsored, slots: [] })).toContain("slots");
    expect(paths({ ...sponsored, creatives: display.creatives })).toContain("creatives");
  });

  it("rejects a branch or product listed twice", () => {
    expect(
      createAdBookingBodySchema.safeParse({ ...display, branchIds: [ID(7), ID(7)] }).success,
    ).toBe(false);
    expect(
      createAdBookingBodySchema.safeParse({ ...sponsored, productIds: [ID(6), ID(6)] }).success,
    ).toBe(false);
  });

  it("limits a picture to 3–300 seconds", () => {
    const short = { ...display, creatives: [{ ...display.creatives[0], durationSeconds: 2 }] };
    expect(createAdBookingBodySchema.safeParse(short).success).toBe(false);
  });
});

describe("adBookingIssues", () => {
  it("finds nothing wrong in a consistent booking", () => {
    expect(adBookingIssues(createAdBookingBodySchema.parse(sponsored))).toEqual([]);
  });
});

describe("updateAdBookingBodySchema", () => {
  it("needs at least one change", () => {
    expect(updateAdBookingBodySchema.safeParse({}).success).toBe(false);
    expect(updateAdBookingBodySchema.safeParse({ name: "New" }).success).toBe(true);
  });
});

describe("recordAdClicksBodySchema", () => {
  const click = { impressionId: ID(10), occurredAt: "2026-12-12T05:00:00.000Z" };

  it("accepts a batch of taps", () => {
    expect(
      recordAdClicksBodySchema.safeParse({ clicks: [click, { ...click, impressionId: ID(11) }] })
        .success,
    ).toBe(true);
  });

  it("rejects a view tapped twice in one batch", () => {
    expect(recordAdClicksBodySchema.safeParse({ clicks: [click, click] }).success).toBe(false);
  });
});

describe("ad budget arithmetic", () => {
  it("counts the views a budget pays for", () => {
    expect(adUnitsWithinBudget(paisa(1_000_000), paisa(20_000))).toBe(50_000);
    expect(adUnitsWithinBudget(paisa(1_000), paisa(300))).toBe(3_333);
  });

  it("charges per thousand, rounding half a paisa up, capped at the budget", () => {
    const booking = {
      pricing: "per_thousand" as const,
      amountPaisa: paisa(1_000),
      ratePerThousandPaisa: paisa(300),
    };
    expect(adChargePaisa(booking, 0)).toBe(0);
    expect(adChargePaisa(booking, 1_005)).toBe(302);
    expect(adChargePaisa(booking, 1_001)).toBe(300);
    expect(adChargePaisa(booking, 9_999)).toBe(1_000);
  });

  it("charges a fixed fee whatever was shown", () => {
    expect(
      adChargePaisa({ pricing: "flat", amountPaisa: paisa(5_000), ratePerThousandPaisa: null }, 7),
    ).toBe(5_000);
  });
});

describe("ad proof of play and bills", () => {
  it("counts plays for display ads and views for sponsored products", () => {
    expect(adUnitOf("in_store_screen")).toBe("play");
    expect(adUnitOf("customer_display")).toBe("play");
    expect(adUnitOf("sponsored_product")).toBe("view");
  });

  it("rejects a performance period that ends before it starts", () => {
    expect(
      adPerformanceQuerySchema.safeParse({ from: "2026-12-10", to: "2026-12-01" }).success,
    ).toBe(false);
    expect(createAdBillBodySchema.parse({ id: ID(20) }).note).toBeNull();
  });
});
