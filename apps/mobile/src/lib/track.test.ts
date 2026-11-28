import type { Telemetry } from '@simon/contracts';
import { describe, expect, it } from 'vitest';
import { EMPTY_TRACK, NO_TRACK, holdTrack, toVehicleTrack } from './track';

const NOW = Date.parse('2026-11-28T12:00:00Z');
const at = (minute: number, latitude: number, vehicleId = 'v1'): Telemetry => ({
  id: `${vehicleId}-${minute}`, vehicleId, recordedAt: new Date(NOW + minute * 60_000).toISOString(),
  latitude, longitude: -74.08, speedKmh: 40, fuelLiters: 20, temperatureCelsius: 85,
});

describe('toVehicleTrack', () => {
  it('needs at least two valid readings of the vehicle', () => {
    expect(toVehicleTrack([], 'v1')).toEqual(EMPTY_TRACK);
    expect(toVehicleTrack([at(0, 4.65), at(1, 4.651, 'v2')], 'v1')).toEqual(EMPTY_TRACK);
  });
  it('orders by time, drops duplicates and marks start and end', () => {
    const track = toVehicleTrack([at(2, 4.652), at(0, 4.65), at(1, 4.651), at(1, 4.651)], 'v1');
    expect(track.segments).toHaveLength(1);
    expect(track.segments[0]).toHaveLength(3);
    expect(track.start?.latitude).toBe(4.65);
    expect(track.end?.latitude).toBe(4.652);
  });
  it('splits the line on large spatial and time gaps', () => {
    expect(toVehicleTrack([at(0, 4.65), at(1, 4.651), at(2, 4.681), at(3, 4.682)], 'v1').segments).toHaveLength(2);
    expect(toVehicleTrack([at(0, 4.65), at(1, 4.651), at(17, 4.6511), at(18, 4.652)], 'v1').segments).toHaveLength(2);
  });
});

describe('holdTrack', () => {
  const history = [at(0, 4.65), at(1, 4.651), at(2, 4.652)];
  it('clears when nothing is selected', () => {
    expect(holdTrack(NO_TRACK, null, [], true)).toBe(NO_TRACK);
  });
  it('is built once from network history and then kept for the vehicle', () => {
    const held = holdTrack(NO_TRACK, 'v1', history, true);
    expect(held.track.segments).toHaveLength(1);
    expect(holdTrack(held, 'v1', [...history, at(3, 4.653)], true)).toBe(held);
  });
  it('rebuilds when another vehicle is selected', () => {
    const held = holdTrack(NO_TRACK, 'v1', history, true);
    expect(holdTrack(held, 'v2', [at(0, 4.7, 'v2'), at(1, 4.701, 'v2')], true)).not.toBe(held);
  });
});
