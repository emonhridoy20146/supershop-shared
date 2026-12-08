import { describe, expect, it } from "vitest";
import {
  distanceMetres,
  geoPointSchema,
  geoPolygonSchema,
  optimiseStopOrder,
  pointInPolygon,
  routeMetres,
} from "./geo";

// Bogura town centre (Satmatha) and a square around it.
const satmatha = { lat: 24.8465, lng: 89.3773 };
const square = [
  { lat: 24.83, lng: 89.36 },
  { lat: 24.83, lng: 89.4 },
  { lat: 24.87, lng: 89.4 },
  { lat: 24.87, lng: 89.36 },
];

describe("delivery geometry (INT-11, D-171)", () => {
  it("finds a pin inside or outside a zone outline", () => {
    expect(pointInPolygon(satmatha, square)).toBe(true);
    expect(pointInPolygon({ lat: 24.9, lng: 89.3773 }, square)).toBe(false);
    // A concave (L-shaped) zone: the notch is outside.
    const lShape = [
      { lat: 0, lng: 0 },
      { lat: 0, lng: 4 },
      { lat: 2, lng: 4 },
      { lat: 2, lng: 2 },
      { lat: 4, lng: 2 },
      { lat: 4, lng: 0 },
    ];
    expect(pointInPolygon({ lat: 1, lng: 3 }, lShape)).toBe(true);
    expect(pointInPolygon({ lat: 3, lng: 3 }, lShape)).toBe(false);
    expect(pointInPolygon(satmatha, square.slice(0, 2))).toBe(false);
  });

  it("measures distance in whole metres", () => {
    expect(distanceMetres(satmatha, satmatha)).toBe(0);
    // Bogura to Dhaka (Zero Point) is about 165 km as the crow flies.
    const dhaka = { lat: 23.7266, lng: 90.4103 };
    const metres = distanceMetres(satmatha, dhaka);
    expect(metres).toBeGreaterThan(160_000);
    expect(metres).toBeLessThan(170_000);
    expect(Number.isInteger(metres)).toBe(true);
  });

  it("keeps pins inside Bangladesh and outlines of 3 to 500 corners", () => {
    expect(geoPointSchema.parse({ lat: 24.84651234, lng: 89.37731 })).toEqual({
      lat: 24.846512,
      lng: 89.37731,
    });
    expect(geoPointSchema.safeParse({ lat: 51.5, lng: -0.12 }).success).toBe(false);
    expect(geoPolygonSchema.safeParse(square.slice(0, 2)).success).toBe(false);
    expect(geoPolygonSchema.safeParse(square).success).toBe(true);
  });
});

describe("optimiseStopOrder (ONL-28)", () => {
  // Four stops along a road east of the shop, given out of order, and one without a pin.
  const shop = { lat: 24.85, lng: 89.37 };
  const east = (km: number) => ({ lat: 24.85, lng: 89.37 + km * 0.0099 });
  it("visits stops along the way, nearest first, unpinned last", () => {
    const stops = [east(3), null, east(1), east(4), east(2)];
    expect(optimiseStopOrder(shop, stops)).toEqual([2, 4, 0, 3, 1]);
  });

  it("is never longer than the order given, and fixes a crossing the greedy pass leaves", () => {
    // Greedy goes to the near stop west, then crosses back east past the shop.
    const west = { lat: 24.85, lng: 89.37 - 0.0099 * 1 };
    const stops = [east(1.2), west, east(2.5), east(3.5)];
    const order = optimiseStopOrder(shop, stops);
    const visited = order.map((index) => stops[index] ?? null);
    expect(routeMetres(shop, visited)).toBeLessThanOrEqual(routeMetres(shop, stops));
    expect(order).toHaveLength(4);
    expect(new Set(order).size).toBe(4);
  });

  it("works without a known start and with no stops", () => {
    expect(optimiseStopOrder(null, [])).toEqual([]);
    expect(optimiseStopOrder(null, [east(2), east(1), east(3)])).toHaveLength(3);
    expect(routeMetres(shop, [null])).toBe(0);
  });
});
