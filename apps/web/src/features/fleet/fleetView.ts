import type { Alert, Role, Snapshot, Telemetry, Vehicle } from '@simon/contracts';
import { ageSeconds, isStale } from '../../lib/time';

// Pure presentation logic: no React, no I/O. Components only render its output.

export type VehicleStatus = 'alert' | 'stale' | 'ok' | 'no-data';

export const STATUS_LABEL: Record<VehicleStatus, string> = {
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
}

export const canSeeAlerts = (role: Role) => role === 'Admin';

/**
 * Alerts are already omitted by the API for operators; the role check here is a
 * second guard so the UI never renders alert state for a non-admin session.
 */
export function visibleAlerts(snapshot: Snapshot | null, role: Role): Alert[] {
  if (!snapshot || !canSeeAlerts(role)) return [];
  return snapshot.alerts.filter(a => a.resolvedAt === null);
}

export function toVehicleViews(snapshot: Snapshot | null, role: Role, ctx: FreshnessContext): VehicleView[] {
  if (!snapshot) return [];
  const alerts = new Map(visibleAlerts(snapshot, role).map(a => [a.vehicleId, a]));
  return snapshot.vehicles
    .map(v => toVehicleView(v, alerts.get(v.id) ?? null, ctx))
    .sort((a, b) => a.plate.localeCompare(b.plate));
}

function toVehicleView(v: Vehicle, alert: Alert | null, ctx: FreshnessContext): VehicleView {
  const age = v.latest ? ageSeconds(v.latest.recordedAt, ctx.nowMs, ctx.clockOffsetMs) : null;
  const stale = v.latest ? isStale(age, ctx.staleAfterSeconds) : false;
  const status: VehicleStatus = !v.latest ? 'no-data' : alert ? 'alert' : stale ? 'stale' : 'ok';
  return { id: v.id, plate: v.plate, deviceId: v.deviceId, latest: v.latest, ageSeconds: age, stale, status, alert };
}

export interface FleetSummary {
  total: number;
  reporting: number;
  stale: number;
  alerts: number;
}

export function summarize(views: VehicleView[]): FleetSummary {
  return {
    total: views.length,
    reporting: views.filter(v => v.latest && !v.stale).length,
    stale: views.filter(v => v.stale).length,
    alerts: views.filter(v => v.alert).length,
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

/** Most urgent first, so a problem is never buried below healthy vehicles. */
const STATUS_PRIORITY: Record<VehicleStatus, number> = { alert: 0, stale: 1, 'no-data': 2, ok: 3 };

export function sortByPriority(views: VehicleView[]): VehicleView[] {
  return [...views].sort((a, b) => STATUS_PRIORITY[a.status] - STATUS_PRIORITY[b.status] || a.plate.localeCompare(b.plate));
}

export type StatusFilter = 'all' | VehicleStatus;

/** `query` matches the plate only: operators must not be able to search by real device id. */
export function filterVehicles(views: VehicleView[], filter: StatusFilter, query: string): VehicleView[] {
  const q = query.trim().toLowerCase();
  return views.filter(v => (filter === 'all' || v.status === filter) && (q === '' || v.plate.toLowerCase().includes(q)));
}
