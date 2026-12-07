import { describe, expect, it } from "vitest";
import { distanceMetres, geoPointSchema, geoPolygonSchema, pointInPolygon } from "./geo";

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
