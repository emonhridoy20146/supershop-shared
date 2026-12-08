import { describe, expect, it } from "vitest";
import {
  pickPathQuerySchema,
  setDarkStoreSlotsBodySchema,
  setOrderBayBodySchema,
} from "./dark-store";
import { createRiderTripBodySchema } from "./rider-trips";

const a = "01900000-0000-7000-8000-000000000001";
const b = "01900000-0000-7000-8000-000000000002";

describe("dark-store schemas (ONL-27, ONL-28)", () => {
  it("reads a comma list of orders once each", () => {
    expect(pickPathQuerySchema.parse({ orderIds: `${a}, ${b},${a}` }).orderIds).toEqual([a, b]);
    expect(pickPathQuerySchema.safeParse({ orderIds: "nope" }).success).toBe(false);
  });

  it("upper-cases a bay and refuses other characters", () => {
    expect(setOrderBayBodySchema.parse({ bay: " b-03 " }).bay).toBe("B-03");
    expect(setOrderBayBodySchema.safeParse({ bay: "B 03" }).success).toBe(false);
    expect(setOrderBayBodySchema.parse({ bay: null }).bay).toBeNull();
  });

  it("lists each product and each trip order once", () => {
    const slot = { variantId: a, binId: b };
    expect(
      setDarkStoreSlotsBodySchema.safeParse({ branchId: a, slots: [slot, slot] }).success,
    ).toBe(false);
    const trip = { id: a, branchId: a, riderId: b, orderIds: [a, a] };
    expect(createRiderTripBodySchema.safeParse(trip).success).toBe(false);
  });
});

describe("masked call webhook (ONL-29)", () => {
  it("reads a status change and an inbound call", async () => {
    const { voiceWebhookBodySchema } = await import("./masked-calls");
    expect(
      voiceWebhookBodySchema.parse({
        event: "status",
        reference: a,
        status: "completed",
        durationSeconds: 42,
      }),
    ).toMatchObject({ event: "status", durationSeconds: 42 });
    expect(
      voiceWebhookBodySchema.safeParse({ event: "status", reference: a, status: "odd" }).success,
    ).toBe(false);
    expect(
      voiceWebhookBodySchema.parse({ event: "inbound", from: "01712345678", to: "09612000000" })
        .event,
    ).toBe("inbound");
  });
});
