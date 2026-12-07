import { describe, expect, it } from "vitest";
import { createUuidV7Generator } from "../ids";
import { createOrderScheduleBodySchema, updateOrderScheduleBodySchema } from "./order-schedules";
import { deliverOrderBodySchema, riderLocationBodySchema, riderRouteBodySchema } from "./orders";

const newId = createUuidV7Generator();
const line = { variantId: newId(), qtyMilli: 2_000 };
const address = { line: "House 4, College Road", area: "Sadar", district: "Bogura" };

describe("scheduled orders (ONL-17, D-172)", () => {
  it("needs an address to deliver, lines once each and an end after the start", () => {
    const base = {
      id: newId(),
      branchId: newId(),
      name: "Weekly basket",
      firstDate: "2026-12-10",
      fulfilment: "delivery",
      address,
      frequency: "weekly",
      lines: [line],
    };
    expect(createOrderScheduleBodySchema.parse(base)).toMatchObject({
      paymentMethod: "cod",
      substitutionPreference: "call_me",
      slotId: null,
      endsOn: null,
      note: null,
    });
    expect(createOrderScheduleBodySchema.safeParse({ ...base, address: null }).success).toBe(false);
    expect(
      createOrderScheduleBodySchema.safeParse({ ...base, fulfilment: "pickup", address: null })
        .success,
    ).toBe(true);
    expect(createOrderScheduleBodySchema.safeParse({ ...base, lines: [line, line] }).success).toBe(
      false,
    );
    expect(createOrderScheduleBodySchema.safeParse({ ...base, endsOn: "2026-12-09" }).success).toBe(
      false,
    );
    expect(updateOrderScheduleBodySchema.safeParse({}).success).toBe(false);
    expect(updateOrderScheduleBodySchema.parse({ nextRunOn: "2026-12-20" })).toEqual({
      nextRunOn: "2026-12-20",
    });
  });
});

describe("rider flow (ONL-15, D-172)", () => {
  it("takes the customer's code, a photo or a pin at the door", () => {
    expect(deliverOrderBodySchema.parse({ codCollectedPaisa: 0, otp: " 4821 " })).toMatchObject({
      otp: "4821",
    });
    expect(deliverOrderBodySchema.safeParse({ codCollectedPaisa: 0, otp: "48a1" }).success).toBe(
      false,
    );
    expect(
      deliverOrderBodySchema.safeParse({
        codCollectedPaisa: 0,
        location: { lat: 51.5, lng: -0.12 },
      }).success,
    ).toBe(false);
  });

  it("keeps positions in Bangladesh and each stop once", () => {
    expect(riderLocationBodySchema.parse({ lat: 24.8465123, lng: 89.3773, accuracyM: 8 })).toEqual({
      lat: 24.846512,
      lng: 89.3773,
      accuracyM: 8,
    });
    expect(riderLocationBodySchema.safeParse({ lat: 0, lng: 0 }).success).toBe(false);
    const id = newId();
    expect(riderRouteBodySchema.safeParse({ orderIds: [id, id] }).success).toBe(false);
  });
});
