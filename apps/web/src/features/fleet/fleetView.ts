import type { Alert, Incident, Role, Snapshot, Telemetry, Vehicle } from '@simon/contracts';
import { ageSeconds, isStale } from '../../lib/time';

// Pure presentation logic: no React, no I/O. Components only render its output.

export type VehicleStatus = 'accident' | 'alert' | 'stale' | 'ok' | 'no-data';

export const STATUS_LABEL: Record<VehicleStatus, string> = {
  accident: 'Accidente',
  alert: 'Alerta de combustible',
  stale: 'Dato obsoleto',
  ok: 'Reportando',
  'no-data': 'Sin telemetría',
};

export interface FreshnessContext {
  nowMs: number;
  /** serverTime - clientTime at the last successful sync. */
  clockOffsetMs: number;
  staleAfterSeconds: number;
}

export interface VehicleView {
  id: string;
  plate: string;
  /** As returned by the API: full serial for admins, masked for operators. */
  deviceId: string;
  latest: Telemetry | null;
  ageSeconds: number | null;
  stale: boolean;
  status: VehicleStatus;
  /** Only ever set for admins. */
  alert: Alert | null;
  /** Open accident; only ever set for admins. */
  incident: Incident | null;
}

/** Admin and SuperAdmin see alerts, incidents and real ids; operators never do. */
export const canSeeAlerts = (role: Role) => role === 'Admin' || role === 'SuperAdmin';

/**
 * Alerts are already omitted by the API for operators; the role check here is a
 * second guard so the UI never renders alert state for a non-admin session.
 */
export function visibleAlerts(snapshot: Snapshot | null, role: Role): Alert[] {
  if (!snapshot || !canSeeAlerts(role)) return [];
  return snapshot.alerts.filter(a => a.resolvedAt === null);
}

/**
 * Open incidents (accidents), same double guard as alerts. A snapshot cached before
 * incidents existed has no `incidents` field: treated as none.
 */
export function visibleIncidents(snapshot: Snapshot | null, role: Role): Incident[] {
  if (!snapshot || !canSeeAlerts(role)) return [];
  return (snapshot.incidents ?? []).filter(i => i.resolvedAt === null);
}

export function toVehicleViews(snapshot: Snapshot | null, role: Role, ctx: FreshnessContext): VehicleView[] {
  if (!snapshot) return [];
  const alerts = new Map(visibleAlerts(snapshot, role).map(a => [a.vehicleId, a]));
  const incidents = new Map(visibleIncidents(snapshot, role).map(i => [i.vehicleId, i]));
  return snapshot.vehicles
    .map(v => toVehicleView(v, alerts.get(v.id) ?? null, incidents.get(v.id) ?? null, ctx))
    .sort((a, b) => a.plate.localeCompare(b.plate));
}

function toVehicleView(v: Vehicle, alert: Alert | null, incident: Incident | null, ctx: FreshnessContext): VehicleView {
  const age = v.latest ? ageSeconds(v.latest.recordedAt, ctx.nowMs, ctx.clockOffsetMs) : null;
  const stale = v.latest ? isStale(age, ctx.staleAfterSeconds) : false;
  // An accident outranks everything, even a vehicle without telemetry: it is the most urgent state.
  const status: VehicleStatus = incident ? 'accident' : !v.latest ? 'no-data' : alert ? 'alert' : stale ? 'stale' : 'ok';
  return { id: v.id, plate: v.plate, deviceId: v.deviceId, latest: v.latest, ageSeconds: age, stale, status, alert, incident };
}

export interface FleetSummary {
  total: number;
  reporting: number;
  stale: number;
  alerts: number;
  /** Vehicles with an open accident (always 0 for operators). */
  accidents: number;
}

export function summarize(views: VehicleView[]): FleetSummary {
  return {
    total: views.length,
    reporting: views.filter(v => v.latest && !v.stale).length,
    stale: views.filter(v => v.stale).length,
    alerts: views.filter(v => v.alert).length,
    accidents: views.filter(v => v.incident).length,
  };
}

export interface ChartPoint {
  t: number;
  speedKmh: number;
  fuelLiters: number;
}

/** Chronological, de-duplicated by timestamp, invalid rows dropped. */
export function toChartPoints(history: Telemetry[]): ChartPoint[] {
  const byTime = new Map<number, ChartPoint>();
  for (const r of history) {
    const t = Date.parse(r.recordedAt);
    if (Number.isNaN(t) || !Number.isFinite(r.speedKmh) || !Number.isFinite(r.fuelLiters)) continue;
    byTime.set(t, { t, speedKmh: r.speedKmh, fuelLiters: r.fuelLiters });
  }
  return [...byTime.values()].sort((a, b) => a.t - b.t);
}

/** serverTime - receivedAt, used to measure data age on the server clock. */
export function clockOffset(serverTime: string, receivedAtMs: number): number {
  const t = Date.parse(serverTime);
  return Number.isNaN(t) ? 0 : t - receivedAtMs;
}

export type AlertedVehicle = VehicleView & { alert: Alert };

/** Vehicles with an active alert, most urgent (lowest autonomy) first. */
export function alertedVehicles(views: VehicleView[]): AlertedVehicle[] {
  return views
    .filter((v): v is AlertedVehicle => v.alert !== null)
    .sort((a, b) => a.alert.autonomyMinutes - b.alert.autonomyMinutes);
}

export type AccidentVehicle = VehicleView & { incident: Incident };

/** Vehicles with an open accident, oldest first (longest waiting for attention). */
export function accidentVehicles(views: VehicleView[]): AccidentVehicle[] {
  return views
    .filter((v): v is AccidentVehicle => v.incident !== null)
    .sort((a, b) => Date.parse(a.incident.createdAt) - Date.parse(b.incident.createdAt) || a.plate.localeCompare(b.plate));
}

/** Most urgent first, so a problem is never buried below healthy vehicles. */
const STATUS_PRIORITY: Record<VehicleStatus, number> = { accident: 0, alert: 1, stale: 2, 'no-data': 3, ok: 4 };

export function sortByPriority(views: VehicleView[]): VehicleView[] {
  return [...views].sort((a, b) => STATUS_PRIORITY[a.status] - STATUS_PRIORITY[b.status] || a.plate.localeCompare(b.plate));
}

export type StatusFilter = 'all' | VehicleStatus;

/** `query` matches the plate only: operators must not be able to search by real device id. */
export function filterVehicles(views: VehicleView[], filter: StatusFilter, query: string): VehicleView[] {
  const q = query.trim().toLowerCase();
  return views.filter(v => (filter === 'all' || v.status === filter) && (q === '' || v.plate.toLowerCase().includes(q)));
}

export interface TrackPoint {
  latitude: number;
  longitude: number;
  /** Epoch ms of the reading. */
  t: number;
}

export interface VehicleTrack {
  /** Continuous stretches of at least two points; a gap starts a new segment. */
  segments: TrackPoint[][];
  /** Oldest and newest valid readings; null when there is nothing to draw. */
  start: TrackPoint | null;
  end: TrackPoint | null;
}

export const EMPTY_TRACK: VehicleTrack = { segments: [], start: null, end: null };

/** Consecutive readings farther apart than this are not joined (signal loss, late data). */
export const TRACK_MAX_GAP_METERS = 2000;
export const TRACK_MAX_GAP_MS = 15 * 60_000;

const EARTH_RADIUS_METERS = 6_371_000;

/** Great-circle distance in meters. */
export function distanceMeters(a: Pick<TrackPoint, 'latitude' | 'longitude'>, b: Pick<TrackPoint, 'latitude' | 'longitude'>): number {
  const rad = Math.PI / 180;
  const dLat = (b.latitude - a.latitude) * rad;
  const dLng = (b.longitude - a.longitude) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(h)));
}

const validPosition = (r: Telemetry) =>
  Number.isFinite(r.latitude) && Number.isFinite(r.longitude) && Math.abs(r.latitude) <= 90 && Math.abs(r.longitude) <= 180;

/**
 * Builds the recent path of one vehicle from its history: readings of other
 * vehicles and invalid rows are dropped, duplicates collapse by timestamp and the
 * result is chronological. Jumps in space or time split the line instead of
 * drawing a straight segment that the vehicle never travelled.
 */
export function toVehicleTrack(
  history: Telemetry[],
  vehicleId: string,
  limits: { maxGapMeters: number; maxGapMs: number } = { maxGapMeters: TRACK_MAX_GAP_METERS, maxGapMs: TRACK_MAX_GAP_MS },
): VehicleTrack {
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
    if (next.t - prev.t > limits.maxGapMs || distanceMeters(prev, next) > limits.maxGapMeters) {
      if (current.length >= 2) segments.push(current);
      current = [];
    }
    current.push(next);
  }
  if (current.length >= 2) segments.push(current);
  return { segments, start: points[0], end: points[points.length - 1] };
}

/**
 * The path drawn on the map is a history snapshot, not a live line: it is built once per
 * vehicle + range and kept while new readings arrive (the marker shows the live position).
 */
export interface HeldTrack {
  /** `${vehicleId}:${rangeMinutes}`; null when nothing is selected. */
  key: string | null;
  /** True once built from network history of this key; it is then never rebuilt for the key. */
  complete: boolean;
  /** Readings the track was built from (identity check, avoids recomputing on re-renders). */
  readings: Telemetry[] | null;
  track: VehicleTrack;
}

export const NO_TRACK: HeldTrack = { key: null, complete: true, readings: null, track: EMPTY_TRACK };

export const trackKey = (vehicleId: string, rangeMinutes: number) => `${vehicleId}:${rangeMinutes}`;

/**
 * Next held track. Returns `prev` itself (same reference) when nothing must change, so the
 * map does not touch its source. Rebuilds only when the key (vehicle or range) changes, or
 * while the key still shows a provisional copy (empty/cached) and different readings arrive;
 * once `complete`, later refetches of the same key are ignored.
 * `readings` must belong to `key` (pass [] while the previous key's readings are on screen).
 */
export function holdTrack(prev: HeldTrack, key: string | null, vehicleId: string | null, readings: Telemetry[], complete: boolean): HeldTrack {
  if (key === null || vehicleId === null) return prev.key === null ? prev : NO_TRACK;
  if (prev.key === key && (prev.complete || (prev.readings === readings && !complete))) return prev;
  return { key, complete, readings, track: toVehicleTrack(readings, vehicleId) };
}

/** Visible area of the map in degrees (west/east longitude, south/north latitude). */
export interface ViewBounds {
  west: number;
  south: number;
  east: number;
  north: number;
}

/** Share of the view, on each side, that counts as "near the edge" when following a vehicle. */
export const FOLLOW_EDGE_RATIO = 0.2;

/**
 * True when the followed position is outside the view or inside its outer band
 * (`edgeRatio` of the width/height on each side), so the map should recenter on it.
 * Positions comfortably inside the view return false: the map does not move on every
 * reading. Invalid input returns false (never pan to a bad coordinate). Assumes the view
 * does not cross the antimeridian (the fleet operates far from it).
 */
export function shouldRecenter(
  position: Pick<TrackPoint, 'latitude' | 'longitude'>,
  view: ViewBounds,
  edgeRatio: number = FOLLOW_EDGE_RATIO,
): boolean {
  const values = [position.latitude, position.longitude, view.west, view.south, view.east, view.north, edgeRatio];
  if (!values.every(Number.isFinite)) return false;
  const width = view.east - view.west;
  const height = view.north - view.south;
  if (width <= 0 || height <= 0) return false;
  const ratio = Math.min(Math.max(edgeRatio, 0), 0.45);
  const insetX = width * ratio;
  const insetY = height * ratio;
  return position.longitude < view.west + insetX || position.longitude > view.east - insetX
    || position.latitude < view.south + insetY || position.latitude > view.north - insetY;
}
