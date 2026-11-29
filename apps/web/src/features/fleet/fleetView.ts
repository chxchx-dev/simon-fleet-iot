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
  position: { latitude: number; longitude: number },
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
