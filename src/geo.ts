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

/** A stop to visit: its position in the caller's list and its pin (null = not pinned). */
interface IndexedPoint {
  readonly index: number;
  readonly point: GeoPoint;
}

/** Improvement passes of the 2-opt step (a trip has at most a few dozen stops). */
const MAX_TWO_OPT_PASSES = 200;

/** Metres along the path from the start (an unknown start costs nothing to the first stop). */
function pathMetres(start: GeoPoint | null, route: readonly IndexedPoint[]): number {
  return route.reduce<{ at: GeoPoint | null; metres: number }>(
    (walked, stop) => ({
      at: stop.point,
      metres: walked.metres + (walked.at ? distanceMetres(walked.at, stop.point) : 0),
    }),
    { at: start, metres: 0 },
  ).metres;
}

/** Nearest stop next, from the start. */
function nearestFirst(start: GeoPoint | null, left: readonly IndexedPoint[]): IndexedPoint[] {
  const [first] = left;
  if (!first) return [];
  const next = start
    ? left.reduce((best, stop) =>
        distanceMetres(start, stop.point) < distanceMetres(start, best.point) ? stop : best,
      )
    : first;
  return [
    next,
    ...nearestFirst(
      next.point,
      left.filter((stop) => stop !== next),
    ),
  ];
}

/** The first reversal of a stretch of the route that makes it shorter, if any. */
function shorterByReversal(
  start: GeoPoint | null,
  route: readonly IndexedPoint[],
): IndexedPoint[] | null {
  const metres = pathMetres(start, route);
  const pairs = route.flatMap((_, from) =>
    route.slice(from + 1).map((__, offset) => [from, from + 1 + offset] as const),
  );
  const reversed = pairs
    .map(([from, to]) => [
      ...route.slice(0, from),
      ...route.slice(from, to + 1).reverse(),
      ...route.slice(to + 1),
    ])
    .find((candidate) => pathMetres(start, candidate) < metres);
  return reversed ?? null;
}

function twoOpt(
  start: GeoPoint | null,
  route: readonly IndexedPoint[],
  passesLeft: number,
): readonly IndexedPoint[] {
  if (passesLeft === 0) return route;
  const better = shorterByReversal(start, route);
  return better ? twoOpt(start, better, passesLeft - 1) : route;
}

/**
 * ONL-28 (D-209): the order to visit stops in, from the shop — nearest stop next, then improved
 * by reversing stretches while that shortens the way (2-opt; the trip ends at the last stop).
 * Stops without a pin follow, in the order given. Returns the callers' indexes in visiting order.
 */
export function optimiseStopOrder(
  start: GeoPoint | null,
  stops: readonly (GeoPoint | null)[],
): number[] {
  const pinned = stops.flatMap((point, index) => (point ? [{ index, point }] : []));
  const unpinned = stops.flatMap((point, index) => (point ? [] : [index]));
  const route = twoOpt(start, nearestFirst(start, pinned), MAX_TWO_OPT_PASSES);
  return [...route.map((stop) => stop.index), ...unpinned];
}

/** Metres from the start through every pinned stop in the order given (null: none pinned). */
export function routeMetres(start: GeoPoint | null, stops: readonly (GeoPoint | null)[]): number {
  return pathMetres(
    start,
    stops.flatMap((point, index) => (point ? [{ index, point }] : [])),
  );
}
