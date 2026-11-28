import { describe, expect, it } from 'vitest';
import type { Alert, Snapshot, Telemetry, Vehicle } from '@simon/contracts';
import { alertedVehicles, clockOffset, filterVehicles, sortByPriority, summarize, toChartPoints, toVehicleViews, visibleAlerts, type VehicleStatus, type VehicleView } from './fleetView';

const NOW = Date.parse('2026-11-28T12:00:00Z');
const ctx = { nowMs: NOW, clockOffsetMs: 0, staleAfterSeconds: 60 };

function reading(vehicleId: string, recordedAt: string, extra: Partial<Telemetry> = {}): Telemetry {
  return { id: `${vehicleId}-${recordedAt}`, vehicleId, recordedAt, latitude: 10.98, longitude: -74.8, speedKmh: 40, fuelLiters: 20, temperatureCelsius: 85, ...extra };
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
};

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
    expect(summarize(views)).toEqual({ total: 4, reporting: 2, stale: 1, alerts: 2 });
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
  const mk = (plate: string, status: VehicleStatus) => ({ id: plate, plate, deviceId: 'd', latest: null, ageSeconds: null, stale: status === 'stale', status, alert: null }) as VehicleView;
  const views = [mk('A-1', 'ok'), mk('B-2', 'stale'), mk('C-3', 'alert'), mk('D-4', 'no-data'), mk('A-0', 'ok')];

  it('orders alert, stale, no-data, ok and then by plate', () => {
    expect(sortByPriority(views).map(v => v.plate)).toEqual(['C-3', 'B-2', 'D-4', 'A-0', 'A-1']);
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
