/**
 * Unified Coordinate Validation & Geospatial Utilities
 *
 * This module consolidates all coordinate validation logic that was previously
 * scattered across mapGeoUtils.ts, geoSpatialMath.ts, and CityMapService.ts.
 * Single source of truth for WGS84 coordinate validation.
 */

export interface GeoPointItem<T = unknown> {
  id: string;
  lat: number | null | undefined;
  lng: number | null | undefined;
  data: T;
}

export interface SpatialCluster<T = unknown> {
  kind: 'single' | 'cluster';
  id: string;
  lat: number;
  lng: number;
  count: number;
  items: GeoPointItem<T>[];
}

export interface LngLatTuple {
  lng: number;
  lat: number;
}

const EARTH_RADIUS_METERS = 6_371_000;

/**
 * Validates that lat/lng are finite non-zero operational coordinates inside valid WGS84 bounds.
 *
 * This is the SINGLE canonical validation function. All other validation functions
 * in the codebase should delegate to this one.
 *
 * Rules:
 * - Must be numbers
 * - Must be finite
 * - Must be within WGS84 bounds: lat [-90, 90], lng [-180, 180]
 * - Must NOT be (0, 0) or near-zero (which indicates missing/uninitialized GPS)
 *
 * @param lat - Latitude in decimal degrees
 * @param lng - Longitude in decimal degrees
 * @returns true if valid operational WGS84 coordinate
 */
export function isValidWgs84Coordinate(lat: unknown, lng: unknown): lat is number {
  if (typeof lat !== 'number' || typeof lng !== 'number') return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return false;
  // Reject (0,0) and near-zero coordinates which indicate missing GPS
  if (Math.abs(lat) < 0.0001 && Math.abs(lng) < 0.0001) return false;
  return true;
}

/**
 * Great-circle Haversine straight-line distance in meters between two WGS84 points.
 * This is strictly straight-line geodesic distance and must NOT be labeled road distance or travel time.
 */
export function haversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_METERS * c;
}

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Deterministic spatial-grid clustering that collapses dense markers below zoom 15
 * without mixing distinct operational collections (events vs incidents).
 */
export function clusterMapPoints<T>(
  items: GeoPointItem<T>[],
  zoom: number,
  options?: { disableClusterAtZoom?: number; cellPixels?: number }
): SpatialCluster<T>[] {
  const valid = items.filter(
    (item): item is GeoPointItem<T> & { lat: number; lng: number } =>
      isValidWgs84Coordinate(item.lat, item.lng)
  );
  if (valid.length === 0) return [];

  const disableAt = options?.disableClusterAtZoom ?? 15;
  if (zoom >= disableAt && valid.length <= 45) {
    return valid.map((item) => ({
      kind: 'single',
      id: item.id,
      lat: item.lat,
      lng: item.lng,
      count: 1,
      items: [item],
    }));
  }

  // Approximate Web Mercator degrees per spatial grid cell at current zoom level.
  const cellPixels = options?.cellPixels ?? 48;
  const worldPixels = 256 * Math.pow(2, Math.max(0, Math.min(20, zoom)));
  const degPerPxLat = 170 / worldPixels;
  const degPerPxLng = 360 / worldPixels;
  const stepLat = Math.max(0.00025, degPerPxLat * cellPixels);
  const stepLng = Math.max(0.00025, degPerPxLng * cellPixels);

  const buckets = new Map<string, Array<GeoPointItem<T> & { lat: number; lng: number }>>();
  for (const item of valid) {
    const row = Math.floor((item.lat + 90) / stepLat);
    const col = Math.floor((item.lng + 180) / stepLng);
    const key = `${row}:${col}`;
    const bucket = buckets.get(key);
    if (bucket) {
      bucket.push(item);
    } else {
      buckets.set(key, [item]);
    }
  }

  const out: SpatialCluster<T>[] = [];
  for (const [key, group] of buckets.entries()) {
    if (group.length === 1) {
      const only = group[0];
      out.push({
        kind: 'single',
        id: only.id,
        lat: only.lat,
        lng: only.lng,
        count: 1,
        items: [only],
      });
    } else {
      let sumLat = 0;
      let sumLng = 0;
      for (const item of group) {
        sumLat += item.lat;
        sumLng += item.lng;
      }
      out.push({
        kind: 'cluster',
        id: `cluster_${key}_${group.length}`,
        lat: sumLat / group.length,
        lng: sumLng / group.length,
        count: group.length,
        items: group,
      });
    }
  }

  return out;
}

export function formatLocationPrecisionLabel(
  locationStatus: 'valid' | 'approximate' | 'missing_or_unavailable',
  accuracyMeters?: number | null
): string {
  if (locationStatus === 'missing_or_unavailable') {
    return 'No verified coordinates (unmapped)';
  }
  const accText =
    typeof accuracyMeters === 'number' && Number.isFinite(accuracyMeters) && accuracyMeters > 0
      ? ` (+/- ${Math.round(accuracyMeters)}m)`
      : '';
  return locationStatus === 'approximate'
    ? `Approximate fix${accText}`
    : `GPS fix${accText}`;
}

/**
 * Point-in-ring test for polygon boundaries (ray casting algorithm)
 */
export function pointInRing(lng: number, lat: number, ring: number[][]): boolean {
  if (!Array.isArray(ring) || ring.length < 3) return false;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i]?.[0];
    const yi = ring[i]?.[1];
    const xj = ring[j]?.[0];
    const yj = ring[j]?.[1];
    if (
      typeof xi !== 'number' ||
      typeof yi !== 'number' ||
      typeof xj !== 'number' ||
      typeof yj !== 'number'
    ) {
      continue;
    }
    const intersect =
      yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-18) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Point-in-polygon test for GeoJSON Polygon/MultiPolygon geometries
 */
export function pointInPolygonGeometry(
  lat: number,
  lng: number,
  geometry: { type?: string; coordinates?: unknown } | null | undefined
): boolean {
  if (!geometry || !geometry.type || !Array.isArray(geometry.coordinates)) return false;
  if (geometry.type === 'Polygon') {
    const rings = geometry.coordinates as number[][][];
    if (rings.length === 0 || !pointInRing(lng, lat, rings[0])) return false;
    for (let h = 1; h < rings.length; h++) {
      if (pointInRing(lng, lat, rings[h])) return false;
    }
    return true;
  }
  if (geometry.type === 'MultiPolygon') {
    const polys = geometry.coordinates as number[][][][];
    for (const poly of polys) {
      if (!Array.isArray(poly) || poly.length === 0) continue;
      if (!pointInRing(lng, lat, poly[0])) continue;
      let inHole = false;
      for (let h = 1; h < poly.length; h++) {
        if (pointInRing(lng, lat, poly[h])) {
          inHole = true;
          break;
        }
      }
      if (!inHole) return true;
    }
  }
  return false;
}

/**
 * Computes approximate minimum Euclidean-projected distance in meters from a WGS84 point
 * to the segments of a Polygon/MultiPolygon boundary ring.
 */
export function distancePointToSegmentMeters(
  lat: number,
  lng: number,
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const cosLat = Math.cos(toRadians(lat));
  const metersPerDegLat = 111_132.92;
  const metersPerDegLng = 111_319.9 * cosLat;

  const px = (lng - lng1) * metersPerDegLng;
  const py = (lat - lat1) * metersPerDegLat;
  const vx = (lng2 - lng1) * metersPerDegLng;
  const vy = (lat2 - lat1) * metersPerDegLat;

  const lenSq = vx * vx + vy * vy;
  if (lenSq <= 1e-6) {
    return Math.hypot(px, py);
  }
  const t = Math.max(0, Math.min(1, (px * vx + py * vy) / lenSq));
  const projX = t * vx;
  const projY = t * vy;
  return Math.hypot(px - projX, py - projY);
}

export function distanceToPolygonBoundaryMeters(
  lat: number,
  lng: number,
  geometry: { type?: string; coordinates?: unknown } | null | undefined
): number {
  if (!geometry || !geometry.type || !Array.isArray(geometry.coordinates)) {
    return Number.POSITIVE_INFINITY;
  }

  let ringsList: number[][][] = [];
  if (geometry.type === 'Polygon') {
    ringsList = geometry.coordinates as number[][][];
  } else if (geometry.type === 'MultiPolygon') {
    for (const poly of geometry.coordinates as number[][][][]) {
      if (Array.isArray(poly)) ringsList.push(...poly);
    }
  } else {
    return Number.POSITIVE_INFINITY;
  }

  let minDist = Number.POSITIVE_INFINITY;
  for (const ring of ringsList) {
    if (!Array.isArray(ring) || ring.length < 2) continue;
    for (let i = 0; i < ring.length - 1; i++) {
      const p1 = ring[i];
      const p2 = ring[i + 1];
      if (!p1 || !p2 || p1.length < 2 || p2.length < 2) continue;
      const d = distancePointToSegmentMeters(lat, lng, p1[1], p1[0], p2[1], p2[0]);
      if (d < minDist) minDist = d;
    }
  }
  return minDist;
}

export type HazardExposureStatus =
  | 'inside_confirmed'
  | 'uncertain_boundary_overlap'
  | 'near_boundary'
  | 'outside'
  | 'unknown_no_coordinates';

export function classifyHazardExposure(
  lat: number | null | undefined,
  lng: number | null | undefined,
  accuracyMeters: number | null | undefined,
  geometry: { type?: string; coordinates?: unknown },
  nearThresholdMeters = 500
): { status: HazardExposureStatus; distanceToBoundaryMeters: number | null } {
  if (!isValidWgs84Coordinate(lat, lng)) {
    return { status: 'unknown_no_coordinates', distanceToBoundaryMeters: null };
  }
  const safeLat = lat as number;
  const safeLng = lng as number;
  const inside = pointInPolygonGeometry(safeLat, safeLng, geometry);
  const edgeDist = distanceToPolygonBoundaryMeters(safeLat, safeLng, geometry);
  const validDist = Number.isFinite(edgeDist) ? Math.round(edgeDist) : null;
  const uncertainty =
    typeof accuracyMeters === 'number' && Number.isFinite(accuracyMeters) && accuracyMeters > 0
      ? accuracyMeters
      : 0;

  // Do not claim definitive hazard intersection if uncertainty circle crosses boundary.
  if (validDist !== null && uncertainty > 0 && validDist <= uncertainty) {
    return { status: 'uncertain_boundary_overlap', distanceToBoundaryMeters: validDist };
  }
  if (inside) {
    return { status: 'inside_confirmed', distanceToBoundaryMeters: validDist };
  }
  if (validDist !== null && validDist <= nearThresholdMeters) {
    return { status: 'near_boundary', distanceToBoundaryMeters: validDist };
  }
  return { status: 'outside', distanceToBoundaryMeters: validDist };
}

export function validateGeoJsonFeatureCollection(raw: unknown): {
  valid: boolean;
  crs: string;
  validFeatures: Array<{ id: string | number; properties: Record<string, any>; geometry: any }>;
  rejectedFeatureCount: number;
} {
  if (!raw || typeof raw !== 'object') {
    return { valid: false, crs: 'unknown', validFeatures: [], rejectedFeatureCount: 0 };
  }
  const obj = raw as Record<string, any>;
  if (obj.type !== 'FeatureCollection' || !Array.isArray(obj.features)) {
    return { valid: false, crs: 'unknown', validFeatures: [], rejectedFeatureCount: 0 };
  }
  const crsName = String(obj.crs?.properties?.name || 'EPSG:4326 (RFC 7946 WGS84)');
  const validFeatures: Array<{ id: string | number; properties: Record<string, any>; geometry: any }> = [];
  let rejectedFeatureCount = 0;

  for (let idx = 0; idx < obj.features.length; idx++) {
    const feat = obj.features[idx];
    const geom = feat?.geometry;
    if (!feat || feat.type !== 'Feature' || !geom || !geom.type || !geom.coordinates) {
      rejectedFeatureCount += 1;
      continue;
    }
    const coordsOk = validateGeometryCoords(geom.type, geom.coordinates);
    if (!coordsOk) {
      rejectedFeatureCount += 1;
      continue;
    }
    validFeatures.push({
      id: feat.id ?? `feat_${idx}`,
      properties: (feat.properties && typeof feat.properties === 'object' ? feat.properties : {}) as Record<string, any>,
      geometry: geom
    });
  }

  return {
    valid: validFeatures.length > 0,
    crs: crsName,
    validFeatures,
    rejectedFeatureCount
  };
}

function validateGeometryCoords(type: string, coords: any): boolean {
  if (type === 'Point') {
    return Array.isArray(coords) && coords.length >= 2 && isValidWgs84Coordinate(coords[1], coords[0]);
  }
  if (type === 'LineString') {
    return (
      Array.isArray(coords) &&
      coords.length >= 2 &&
      coords.every((pt: any) => Array.isArray(pt) && isValidWgs84Coordinate(pt[1], pt[0]))
    );
  }
  if (type === 'Polygon') {
    return (
      Array.isArray(coords) &&
      coords.length >= 1 &&
      Array.isArray(coords[0]) &&
      coords[0].length >= 4 &&
      coords[0].every((pt: any) => Array.isArray(pt) && isValidWgs84Coordinate(pt[1], pt[0]))
    );
  }
  if (type === 'MultiPolygon') {
    return (
      Array.isArray(coords) &&
      coords.length >= 1 &&
      coords.every((poly: any) => validateGeometryCoords('Polygon', poly))
    );
  }
  if (type === 'MultiLineString') {
    return (
      Array.isArray(coords) &&
      coords.length >= 1 &&
      coords.every((line: any) => validateGeometryCoords('LineString', line))
    );
  }
  return false;
}

/**
 * GeoBoundingBox for viewport filtering
 */
export interface GeoBoundingBox {
  minLat: number;
  minLng: number;
  maxLat: number;
  maxLng: number;
}

export function parseBboxParam(raw: unknown): GeoBoundingBox | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const parts = raw.split(',').map(p => Number(p.trim()));
  if (parts.length !== 4 || parts.some(n => !Number.isFinite(n))) {
    throw Object.assign(new Error('Invalid bbox parameter: expected minLat,minLng,maxLat,maxLng.'), { code: 400 });
  }
  const [minLat, minLng, maxLat, maxLng] = parts;
  if (
    minLat < -90 ||
    maxLat > 90 ||
    minLat > maxLat ||
    minLng < -180 ||
    maxLng > 180 ||
    minLng > maxLng
  ) {
    throw Object.assign(new Error('Invalid bbox bounds.'), { code: 400 });
  }
  return { minLat, minLng, maxLat, maxLng };
}

export function insideBbox(lat: number, lng: number, bbox: GeoBoundingBox | null | undefined): boolean {
  if (!bbox) return true;
  return lat >= bbox.minLat && lat <= bbox.maxLat && lng >= bbox.minLng && lng <= bbox.maxLng;
}

/**
 * Format straight-line distance for display (never implies road distance)
 */
export function formatStraightLineDistance(meters: number | null | undefined): string {
  if (meters == null || !Number.isFinite(meters)) return 'Unknown distance';
  if (meters < 1000) return `${Math.round(meters)} m straight-line`;
  return `${(meters / 1000).toFixed(1)} km straight-line`;
}