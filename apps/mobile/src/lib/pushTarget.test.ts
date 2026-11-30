import { describe, expect, it } from 'vitest';
import { vehicleIdFromPushData } from './pushTarget';

describe('vehicleIdFromPushData', () => {
  it('accepts a well-formed vehicle id and normalizes case', () => {
    expect(vehicleIdFromPushData({ vehicleId: '854F30D5-3cf6-4853-8bfe-ee58d905ad9c' })).toBe('854f30d5-3cf6-4853-8bfe-ee58d905ad9c');
  });
  it.each([null, undefined, 'x', 42, {}, { vehicleId: 7 }, { vehicleId: 'not-a-guid' }, { vehicleId: '../etc/passwd' }])('rejects %j', (value) => {
    expect(vehicleIdFromPushData(value)).toBeNull();
  });
});
