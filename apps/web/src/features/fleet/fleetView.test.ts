import { describe, expect, it } from 'vitest';
import type { Alert, Incident, Snapshot, Telemetry, Vehicle } from '@simon/contracts';
import { accidentVehicles, alertedVehicles, canSeeAlerts, clockOffset, visibleIncidents, filterVehicles, sortByPriority, summarize, toChartPoints, toVehicleViews, visibleAlerts, shouldRecenter, type VehicleStatus, type VehicleView } from './fleetView';

const NOW = Date.parse('2026-11-28T12:00:00Z');
const ctx = { nowMs: NOW, clockOffsetMs: 0, staleAfterSeconds: 60 };

function reading(vehicleId: string, recordedAt: string, extra: Partial<Telemetry> = {}): Telemetry {
  return { id: `${vehicleId}-${recordedAt}`, vehicleId, recordedAt, latitude: 4.65, longitude: -74.08, speedKmh: 40, fuelLiters: 20, temperatureCelsius: 85, ...extra };
}
function vehicle(id: string, plate: string, latest: Telemetry | null): Vehicle {
  return { id, plate, deviceId: 'SIM-****-01', latest };
}
const alert = (vehicleId: string, autonomyMinutes: number): Alert => ({ id: `a-${vehicleId}`, vehicleId, autonomyMinutes, createdAt: '2026-11-28T11:50:00Z', resolvedAt: null });

const snapshot: Snapshot = {
  serverTime: '2026-11-28T12:00:00Z',
  vehicles: [
    vehicle('v3', 'CCC333', null),
    vehicle('v1', 'AAA111', reading('v1', '2026-11-28T11:59:50Z')),
    vehicle('v2', 'BBB222', reading('v2', '2026-11-28T11:55:00Z')),
    vehicle('v4', 'DDD444', reading('v4', '2026-11-28T11:59:55Z')),
  ],
  alerts: [alert('v4', 42), alert('v2', 15)],
  incidents: [],
};
const incident = (vehicleId: string, createdAt = '2026-11-28T11:58:00Z', resolvedAt: string | null = null): Incident =>
  ({ id: `i-${vehicleId}`, vehicleId, kind: 'Accident', createdAt, resolvedAt });

describe('toVehicleViews', () => {
  it('derives status with alert > stale > ok and sorts by plate (admin)', () => {
    const views = toVehicleViews(snapshot, 'Admin', ctx);
    expect(views.map(v => [v.plate, v.status])).toEqual([
      ['AAA111', 'ok'],
      ['BBB222', 'alert'],
      ['CCC333', 'no-data'],
      ['DDD444', 'alert'],
    ]);
    expect(views.find(v => v.id === 'v2')?.stale).toBe(true);
  });

  it('never exposes alert state to operators, even if alerts were present', () => {
    const views = toVehicleViews(snapshot, 'Operator', ctx);
    expect(views.every(v => v.alert === null)).toBe(true);
    expect(views.map(v => v.status)).toEqual(['ok', 'stale', 'no-data', 'ok']);
    expect(visibleAlerts(snapshot, 'Operator')).toEqual([]);
  });

  it('keeps the device id exactly as returned by the API', () => {
    expect(toVehicleViews(snapshot, 'Operator', ctx).every(v => v.deviceId === 'SIM-****-01')).toBe(true);
  });

  it('uses the server clock offset for staleness', () => {
    const behind = toVehicleViews(snapshot, 'Operator', { ...ctx, clockOffsetMs: 120_000 });
    expect(behind.find(v => v.id === 'v1')?.stale).toBe(true);
  });

  it('returns nothing without a snapshot', () => {
    expect(toVehicleViews(null, 'Admin', ctx)).toEqual([]);
  });
});

describe('summarize and alertedVehicles', () => {
  it('counts reporting, stale and alerts', () => {
    const views = toVehicleViews(snapshot, 'Admin', ctx);
    expect(summarize(views)).toEqual({ total: 4, reporting: 2, stale: 1, alerts: 2, accidents: 0 });
  });
  it('orders alerts by lowest autonomy first', () => {
    expect(alertedVehicles(toVehicleViews(snapshot, 'Admin', ctx)).map(v => v.plate)).toEqual(['BBB222', 'DDD444']);
  });
  it('ignores resolved alerts', () => {
    const resolved = { ...snapshot, alerts: [{ ...alert('v2', 15), resolvedAt: '2026-11-28T11:58:00Z' }] };
    expect(visibleAlerts(resolved, 'Admin')).toEqual([]);
  });
});

describe('toChartPoints', () => {
  it('sorts chronologically, de-duplicates timestamps and drops invalid rows', () => {
    const points = toChartPoints([
      reading('v1', '2026-11-28T11:59:00Z', { speedKmh: 50 }),
      reading('v1', '2026-11-28T11:58:00Z', { speedKmh: 30 }),
      reading('v1', '2026-11-28T11:59:00Z', { speedKmh: 55 }),
      reading('v1', 'bad'),
      reading('v1', '2026-11-28T11:57:00Z', { fuelLiters: Number.NaN }),
    ]);
    expect(points.map(p => p.speedKmh)).toEqual([30, 55]);
    expect(points[0].t).toBeLessThan(points[1].t);
  });
});

describe('clockOffset', () => {
  it('is serverTime minus local receive time', () => {
    expect(clockOffset('2026-11-28T12:00:05Z', NOW)).toBe(5000);
    expect(clockOffset('bad', NOW)).toBe(0);
  });
});

describe('sortByPriority / filterVehicles', () => {
  const mk = (plate: string, status: VehicleStatus) => ({ id: plate, plate, deviceId: 'd', latest: null, ageSeconds: null, stale: status === 'stale', status, alert: null, incident: null }) as VehicleView;
  const views = [mk('A-1', 'ok'), mk('B-2', 'stale'), mk('C-3', 'alert'), mk('D-4', 'no-data'), mk('A-0', 'ok')];

  it('orders alert, stale, no-data, ok and then by plate', () => {
    expect(sortByPriority(views).map(v => v.plate)).toEqual(['C-3', 'B-2', 'D-4', 'A-0', 'A-1']);
  });
  it('puts accidents above every other state', () => {
    expect(sortByPriority([...views, mk('Z-9', 'accident')]).map(v => v.plate)[0]).toBe('Z-9');
  });
  it('does not mutate the input', () => {
    sortByPriority(views);
    expect(views[0].plate).toBe('A-1');
  });
  it('filters by status and plate text', () => {
    expect(filterVehicles(views, 'ok', '').map(v => v.plate)).toEqual(['A-1', 'A-0']);
    expect(filterVehicles(views, 'all', ' c-').map(v => v.plate)).toEqual(['C-3']);
    expect(filterVehicles(views, 'alert', 'a-')).toEqual([]);
  });
});

describe('shouldRecenter', () => {
  // Roughly a city-wide view: 0.1° wide, 0.08° tall.
  const view = { west: -74.13, south: 4.61, east: -74.03, north: 4.69 };

  it('keeps the map still while the vehicle is well inside the view', () => {
    expect(shouldRecenter({ latitude: 4.65, longitude: -74.08 }, view)).toBe(false);
  });

  it('recenters when the vehicle leaves the view on any side', () => {
    expect(shouldRecenter({ latitude: 4.65, longitude: -74.2 }, view)).toBe(true);
    expect(shouldRecenter({ latitude: 4.65, longitude: -74.0 }, view)).toBe(true);
    expect(shouldRecenter({ latitude: 4.5, longitude: -74.08 }, view)).toBe(true);
    expect(shouldRecenter({ latitude: 4.75, longitude: -74.08 }, view)).toBe(true);
  });

  it('recenters when the vehicle is inside the view but within the edge band', () => {
    // 20% of 0.1° = 0.02°: the band on the east side starts at -74.05.
    expect(shouldRecenter({ latitude: 4.65, longitude: -74.04 }, view)).toBe(true);
    expect(shouldRecenter({ latitude: 4.65, longitude: -74.06 }, view)).toBe(false);
    // 20% of 0.08° = 0.016°: the band on the north side starts at 4.674.
    expect(shouldRecenter({ latitude: 4.68, longitude: -74.08 }, view)).toBe(true);
  });

  it('honours a custom edge ratio', () => {
    const nearEast = { latitude: 4.65, longitude: -74.04 };
    expect(shouldRecenter(nearEast, view, 0)).toBe(false);
    expect(shouldRecenter(nearEast, view, 0.3)).toBe(true);
  });

  it('never asks to move for invalid positions or degenerate views', () => {
    expect(shouldRecenter({ latitude: Number.NaN, longitude: -74.08 }, view)).toBe(false);
    expect(shouldRecenter({ latitude: 4.65, longitude: Number.POSITIVE_INFINITY }, view)).toBe(false);
    expect(shouldRecenter({ latitude: 4.65, longitude: -74.08 }, { ...view, east: view.west })).toBe(false);
    expect(shouldRecenter({ latitude: 4.65, longitude: -74.08 }, { ...view, north: view.south - 1 })).toBe(false);
  });
});

describe('roles and incidents', () => {
  it('lets Admin and SuperAdmin see alerts, never Operator', () => {
    expect(canSeeAlerts('Admin')).toBe(true);
    expect(canSeeAlerts('SuperAdmin')).toBe(true);
    expect(canSeeAlerts('Operator')).toBe(false);
  });

  const withAccident: Snapshot = { ...snapshot, incidents: [incident('v1'), incident('v3', '2026-11-28T11:40:00Z'), incident('v4', '2026-11-28T11:00:00Z', '2026-11-28T11:30:00Z')] };

  it('marks open accidents with top status for admins and superadmins, ignoring resolved ones', () => {
    for (const role of ['Admin', 'SuperAdmin'] as const) {
      const views = toVehicleViews(withAccident, role, ctx);
      expect(views.map(v => [v.plate, v.status])).toEqual([
        ['AAA111', 'accident'],
        ['BBB222', 'alert'],
        ['CCC333', 'accident'],
        ['DDD444', 'alert'],
      ]);
      expect(summarize(views).accidents).toBe(2);
      expect(sortByPriority(views).slice(0, 2).map(v => v.status)).toEqual(['accident', 'accident']);
    }
  });

  it('keeps the fuel alert alongside an accident on the same vehicle', () => {
    const both = { ...snapshot, incidents: [incident('v2')] };
    const v2 = toVehicleViews(both, 'Admin', ctx).find(v => v.id === 'v2');
    expect(v2?.status).toBe('accident');
    expect(v2?.alert?.autonomyMinutes).toBe(15);
  });

  it('never shows incidents to operators, not even as a different status', () => {
    const views = toVehicleViews(withAccident, 'Operator', ctx);
    expect(visibleIncidents(withAccident, 'Operator')).toEqual([]);
    expect(views.every(v => v.incident === null && v.status !== 'accident')).toBe(true);
    expect(summarize(views).accidents).toBe(0);
  });

  it('orders accident vehicles oldest first', () => {
    expect(accidentVehicles(toVehicleViews(withAccident, 'Admin', ctx)).map(v => v.plate)).toEqual(['CCC333', 'AAA111']);
  });

  it('tolerates a cached snapshot saved before incidents existed', () => {
    const legacy = { serverTime: snapshot.serverTime, vehicles: snapshot.vehicles, alerts: [] } as unknown as Snapshot;
    expect(visibleIncidents(legacy, 'Admin')).toEqual([]);
    expect(toVehicleViews(legacy, 'Admin', ctx).every(v => v.incident === null)).toBe(true);
  });
});
