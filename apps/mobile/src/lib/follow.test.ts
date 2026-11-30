import { describe, expect, it } from 'vitest';
import { regionBounds, shouldRecenter } from './follow';

const view = { west: -74.2, east: -74.0, south: 4.5, north: 4.7 };

describe('shouldRecenter', () => {
  it('stays put while the vehicle is well inside the view', () => {
    expect(shouldRecenter({ latitude: 4.6, longitude: -74.1 }, view)).toBe(false);
  });
  it('recenters when outside the view or in the outer band', () => {
    expect(shouldRecenter({ latitude: 4.6, longitude: -73.9 }, view)).toBe(true);
    expect(shouldRecenter({ latitude: 4.69, longitude: -74.1 }, view)).toBe(true);
  });
  it('ignores invalid input', () => {
    expect(shouldRecenter({ latitude: Number.NaN, longitude: -74.1 }, view)).toBe(false);
    expect(shouldRecenter({ latitude: 4.6, longitude: -74.1 }, { ...view, east: view.west })).toBe(false);
  });
  it('regionBounds converts a region to bounds', () => {
    const b = regionBounds({ latitude: 4.6, longitude: -74.1, latitudeDelta: 0.2, longitudeDelta: 0.2 });
    expect(b.west).toBeCloseTo(-74.2);
    expect(b.north).toBeCloseTo(4.7);
  });
});
