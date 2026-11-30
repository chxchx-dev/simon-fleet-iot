import { describe, expect, it } from 'vitest';
import { ageSeconds, formatAge, formatUtc, isFresh, isStale } from './time';

const NOW = Date.parse('2026-11-28T12:00:00Z');

describe('time helpers', () => {
  it('ageSeconds is never negative and is infinite for invalid dates', () => {
    expect(ageSeconds('2026-11-28T11:59:30Z', NOW)).toBe(30);
    expect(ageSeconds('2026-11-28T12:00:30Z', NOW)).toBe(0);
    expect(ageSeconds('nope', NOW)).toBe(Infinity);
  });
  it('isStale flags missing and old readings', () => {
    expect(isStale(undefined, NOW, 60)).toBe(true);
    expect(isStale('2026-11-28T11:59:30Z', NOW, 60)).toBe(false);
    expect(isStale('2026-11-28T11:58:00Z', NOW, 60)).toBe(true);
  });
  it('formats UTC and ages', () => {
    expect(formatUtc('2026-11-28T14:03:09Z')).toBe('2026-11-28 14:03:09 UTC');
    expect(formatUtc('bad')).toBe('—');
    expect(formatAge(5)).toBe('hace 5 s');
    expect(formatAge(125)).toBe('hace 2 min');
    expect(formatAge(7300)).toBe('hace 2 h');
    expect(formatAge(Infinity)).toBe('sin datos');
  });
  it('cache entries are fresh only if written in the past and within the max age', () => {
    expect(isFresh(NOW - 1000, NOW, 60_000)).toBe(true);
    expect(isFresh(NOW - 61_000, NOW, 60_000)).toBe(false);
    expect(isFresh(NOW + 1000, NOW, 60_000)).toBe(false);
  });
});
