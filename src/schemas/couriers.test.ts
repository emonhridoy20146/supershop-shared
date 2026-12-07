import { describe, expect, it } from "vitest";
import { createUuidV7Generator } from "../ids";
import {
  createCourierBookingBodySchema,
  createCourierRemittanceBodySchema,
  mapAutocompleteQuerySchema,
} from "./couriers";
import { storeAddressSchema, storeZoneMatchQuerySchema } from "./store";
import { createDeliveryZoneBodySchema } from "./storefront";

const newId = createUuidV7Generator();

describe("courier and map schemas (INT-03, INT-11, ONL-18, D-171)", () => {
  it("books a parcel by weight and takes each remitted parcel once", () => {
    expect(
      createCourierBookingBodySchema.safeParse({
        id: newId(),
        orderId: newId(),
        courier: "pathao",
        weightGrams: 0,
      })
        .success,
    ).toBe(false);
    const remittance = {
      id: newId(),
      courier: "steadfast",
      paidOn: "2026-12-07",
      reference: "INV-1",
      cashAccountId: newId(),
      netPaisa: 9_000,
      lines: [
        { consignmentId: "sf123", codPaisa: 10_000, feePaisa: 1_000 },
        { consignmentId: "SF123", codPaisa: 0 },
      ],
    };
    expect(createCourierRemittanceBodySchema.safeParse(remittance).success).toBe(false);
    const single = createCourierRemittanceBodySchema.parse({
      ...remittance,
      lines: remittance.lines.slice(0, 1),
    });
    expect(single.lines[0]?.feePaisa).toBe(1_000);
  });

  it("takes a map pin with an address and a zone drawn instead of named", () => {
    const pinned = storeAddressSchema.parse({
      line: "12 College Road",
      area: "Sadar",
      location: { lat: 24.8465, lng: 89.3773 },
    });
    expect(pinned.location).toEqual({ lat: 24.8465, lng: 89.3773 });
    expect(storeZoneMatchQuerySchema.safeParse({ lat: "24.8" }).success).toBe(false);
    expect(storeZoneMatchQuerySchema.safeParse({ lat: "24.8", lng: "89.3" }).success).toBe(true);
    expect(mapAutocompleteQuerySchema.safeParse({ q: "a" }).success).toBe(false);
    const drawn = createDeliveryZoneBodySchema.safeParse({
      branchId: newId(),
      name: "Town",
      areas: [],
      postcodes: [],
      feePaisa: 5_000,
      polygon: [
        { lat: 24.83, lng: 89.36 },
        { lat: 24.83, lng: 89.4 },
        { lat: 24.87, lng: 89.4 },
      ],
    });
    expect(drawn.success).toBe(true);
  });
});
