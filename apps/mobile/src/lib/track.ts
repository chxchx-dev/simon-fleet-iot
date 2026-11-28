import type { Telemetry } from '@simon/contracts';

// Pure path logic (no React Native, no maps). Same rules as the web dashboard.

export interface TrackPoint { latitude: number; longitude: number; /** Epoch ms. */ t: number }

export interface VehicleTrack {
  /** Continuous stretches of at least two points; a gap starts a new segment. */
  segments: TrackPoint[][];
  start: TrackPoint | null;
  end: TrackPoint | null;
}

export const EMPTY_TRACK: VehicleTrack = { segments: [], start: null, end: null };

/** Consecutive readings farther apart than this are not joined (signal loss, late data). */
export const TRACK_MAX_GAP_METERS = 2000;
export const TRACK_MAX_GAP_MS = 15 * 60_000;

export function distanceMeters(a: Pick<TrackPoint, 'latitude' | 'longitude'>, b: Pick<TrackPoint, 'latitude' | 'longitude'>): number {
  const rad = Math.PI / 180;
  const dLat = (b.latitude - a.latitude) * rad;
  const dLng = (b.longitude - a.longitude) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

const validPosition = (r: Telemetry) =>
  Number.isFinite(r.latitude) && Number.isFinite(r.longitude) && Math.abs(r.latitude) <= 90 && Math.abs(r.longitude) <= 180;

/** Chronological path of one vehicle; jumps in space or time split the line instead of joining it. */
export function toVehicleTrack(history: Telemetry[], vehicleId: string): VehicleTrack {
  const byTime = new Map<number, TrackPoint>();
  for (const r of history) {
    if (r.vehicleId !== vehicleId || !validPosition(r)) continue;
    const t = Date.parse(r.recordedAt);
    if (Number.isNaN(t)) continue;
    byTime.set(t, { latitude: r.latitude, longitude: r.longitude, t });
  }
  const points = [...byTime.values()].sort((a, b) => a.t - b.t);
  if (points.length < 2) return EMPTY_TRACK;

  const segments: TrackPoint[][] = [];
  let current: TrackPoint[] = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1];
    const next = points[i];
    if (next.t - prev.t > TRACK_MAX_GAP_MS || distanceMeters(prev, next) > TRACK_MAX_GAP_METERS) {
      if (current.length >= 2) segments.push(current);
      current = [];
    }
    current.push(next);
  }
  if (current.length >= 2) segments.push(current);
  return { segments, start: points[0], end: points[points.length - 1] };
}

/**
 * The path on the map is a history snapshot, not a live line: built once per vehicle (from network
 * history when it arrives) and kept while new readings come in; the pin shows the live position.
 * Same rule as `holdTrack` in the web dashboard's fleetView (covered by its unit tests).
 */
export interface HeldTrack {
  /** Vehicle id; null when nothing is selected. */
  key: string | null;
  /** True once built from network history of this key; it is then never rebuilt for the key. */
  complete: boolean;
  /** Readings the track was built from (identity check, avoids recomputing on re-renders). */
  readings: Telemetry[] | null;
  track: VehicleTrack;
}

export const NO_TRACK: HeldTrack = { key: null, complete: true, readings: null, track: EMPTY_TRACK };

/** Returns `prev` itself when nothing must change. `readings` must belong to `vehicleId`. */
export function holdTrack(prev: HeldTrack, vehicleId: string | null, readings: Telemetry[], complete: boolean): HeldTrack {
  if (vehicleId === null) return prev.key === null ? prev : NO_TRACK;
  if (prev.key === vehicleId && (prev.complete || (prev.readings === readings && !complete))) return prev;
  return { key: vehicleId, complete, readings, track: toVehicleTrack(readings, vehicleId) };
}
