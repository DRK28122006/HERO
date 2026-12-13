import { isValidWgs84Coordinate, haversineDistanceMeters } from './unifiedGeoUtils';

/**
 * Pure straight-line Haversine geodesic distance in meters.
 * Always display with "straight-line" terminology; never present as travel time or road distance.
 * Re-exported from unifiedGeoUtils for backward compatibility.
 */
export { haversineDistanceMeters as computeStraightLineMeters } from './unifiedGeoUtils';

export function formatStraightLineDistance(meters: number | null | undefined): string {
  if (typeof meters !== 'number' || !Number.isFinite(meters) || meters < 0) {
    return 'Unknown distance';
  }
  if (meters >= 1000) {
    return `${(meters / 1000).toFixed(2)} km (straight-line)`;
  }
  return `${Math.round(meters)} m (straight-line)`;
}

export function formatExposureStatusLabel(
  status:
    | 'inside_confirmed'
    | 'uncertain_boundary_overlap'
    | 'near_boundary'
    | 'outside'
    | 'unknown_no_coordinates'
): { label: string; toneClass: string } {
  switch (status) {
    case 'inside_confirmed':
      return {
        label: 'Inside Reference Envelope',
        toneClass: 'border-amber-300 bg-amber-50 text-amber-900 font-semibold'
      };
    case 'uncertain_boundary_overlap':
      return {
        label: 'Uncertain Overlap (GPS Radius Crosses Edge)',
        toneClass: 'border-orange-300 bg-orange-50 text-orange-900 font-semibold'
      };
    case 'near_boundary':
      return {
        label: 'Near Boundary (Proximity Only)',
        toneClass: 'border-sky-300 bg-sky-50 text-sky-900'
      };
    case 'unknown_no_coordinates':
      return {
        label: 'Unknown (No Coordinates)',
        toneClass: 'border-slate-300 bg-slate-100 text-slate-700'
      };
    default:
      return {
        label: 'Outside Reference Zone',
        toneClass: 'border-slate-200 bg-slate-50 text-slate-600'
      };
  }
}

export function pointInPolygonRing(lng: number, lat: number, ring: number[][]): boolean {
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

import { validateGeoJsonFeatureCollection } from './unifiedGeoUtils';

export function validateFeatureCollectionSummary(raw: unknown): {
  valid: boolean;
  crs: string;
  validFeatureCount: number;
  invalidFeatureCount: number;
} {
  const result = validateGeoJsonFeatureCollection(raw);
  return {
    valid: result.valid,
    crs: result.crs,
    validFeatureCount: result.validFeatures.length,
    invalidFeatureCount: result.rejectedFeatureCount
  };
}
