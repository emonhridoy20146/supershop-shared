/**
 * INT-11, ONL-03 (D-171): delivery geometry. Points are WGS-84 degrees (6 decimals, about 11 cm —
 * not money or quantity, so plain numbers). Zones may be drawn as polygons on the map; an address
 * with a pin is served by the zone whose polygon holds it. Distances are whole metres.
 */
import { z } from "zod";

/** Bangladesh and its sea border, with a margin: a pin outside is a mistake. */
const BD_MIN_LAT = 20.3;
const BD_MAX_LAT = 26.8;
const BD_MIN_LNG = 87.9;
const BD_MAX_LNG = 92.8;
const BD_BOUNDS = {
  minLat: BD_MIN_LAT,
  maxLat: BD_MAX_LAT,
  minLng: BD_MIN_LNG,
  maxLng: BD_MAX_LNG,
} as const;
const DECIMALS = 1_000_000;
const EARTH_RADIUS_M = 6_371_008.8;
const DEGREES_PER_HALF_TURN = 180;
const POLYGON_MIN_POINTS = 3;
const POLYGON_MAX_POINTS = 500;
const HALF = 2;

const roundDegrees = (value: number) => Math.round(value * DECIMALS) / DECIMALS;

export const geoPointSchema = z.strictObject({
  lat: z.number().min(BD_BOUNDS.minLat).max(BD_BOUNDS.maxLat).transform(roundDegrees),
  lng: z.number().min(BD_BOUNDS.minLng).max(BD_BOUNDS.maxLng).transform(roundDegrees),
});
export type GeoPoint = z.output<typeof geoPointSchema>;

/** A zone outline: 3–500 corners in order; the last joins the first (do not repeat it). */
export const geoPolygonSchema = z
  .array(geoPointSchema)
  .min(POLYGON_MIN_POINTS, { error: "Draw at least three corners" })
  .max(POLYGON_MAX_POINTS, { error: "At most 500 corners" });
export type GeoPolygon = z.output<typeof geoPolygonSchema>;

/**
 * Whether the point is inside the polygon (ray casting; a point on an edge counts as inside
 * when the ray test says so — zones should overlap rather than leave gaps).
 */
export function pointInPolygon(point: GeoPoint, polygon: readonly GeoPoint[]): boolean {
  if (polygon.length < POLYGON_MIN_POINTS) return false;
  return polygon.reduce((inside, corner, index) => {
    const previous = polygon[(index + polygon.length - 1) % polygon.length] ?? corner;
    const crosses =
      corner.lat > point.lat !== previous.lat > point.lat &&
      point.lng <
        ((previous.lng - corner.lng) * (point.lat - corner.lat)) / (previous.lat - corner.lat) +
          corner.lng;
    return crosses ? !inside : inside;
  }, false);
}

const radians = (degrees: number) => (degrees * Math.PI) / DEGREES_PER_HALF_TURN;

/** Great-circle (haversine) distance in whole metres. */
export function distanceMetres(from: GeoPoint, to: GeoPoint): number {
  const dLat = radians(to.lat - from.lat);
  const dLng = radians(to.lng - from.lng);
  const a =
    Math.sin(dLat / HALF) ** HALF +
    Math.cos(radians(from.lat)) * Math.cos(radians(to.lat)) * Math.sin(dLng / HALF) ** HALF;
  return Math.round(HALF * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(a))));
}
