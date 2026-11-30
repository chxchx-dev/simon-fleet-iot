import { describe, expect, it } from 'vitest';
import { ageSeconds, formatAge, formatFriendly, formatLocal, formatUtc, isStale } from './time';
import { positiveNumber } from './config';

describe('formatUtc', () => {
  it('renders UTC regardless of the browser zone', () => {
    expect(formatUtc('2026-11-28T09:03:22-05:00')).toBe('2026-11-28 14:03:22 UTC');
  });
  it('returns a dash for invalid input', () => {
    expect(formatUtc('not-a-date')).toBe('—');
  });
});

describe('formatLocal', () => {
  it('formats with a zone name without throwing', () => {
    const text = formatLocal('2026-11-28T14:03:22Z');
    expect(text).toMatch(/2026/);
    expect(text).toMatch(/\d{2}:03:22/);
  });
  it('returns a dash for invalid input', () => {
    expect(formatLocal('nope')).toBe('—');
  });
});

describe('ageSeconds', () => {
  const now = Date.parse('2026-11-28T12:00:00Z');
  it('measures elapsed seconds', () => {
    expect(ageSeconds('2026-11-28T11:59:30Z', now)).toBe(30);
  });
  it('applies the server clock offset', () => {
    // Device clock 20 s behind the server: the reading is 50 s old on the server clock.
    expect(ageSeconds('2026-11-28T11:59:30Z', now, 20_000)).toBe(50);
  });
  it('clamps future timestamps to zero', () => {
    expect(ageSeconds('2026-11-28T12:00:10Z', now)).toBe(0);
  });
  it('returns null for unparseable timestamps', () => {
    expect(ageSeconds('garbage', now)).toBeNull();
  });
});

describe('isStale', () => {
  it('is stale strictly after the threshold', () => {
    expect(isStale(60, 60)).toBe(false);
    expect(isStale(61, 60)).toBe(true);
  });
  it('treats unknown age as stale', () => {
    expect(isStale(null, 60)).toBe(true);
  });
});

describe('formatAge', () => {
  it.each([
    [null, 'sin dato'],
    [5, 'hace 5 s'],
    [125, 'hace 2 min'],
    [7200, 'hace 2 h'],
    [190000, 'hace 2 d'],
  ])('%s -> %s', (input, expected) => {
    expect(formatAge(input)).toBe(expected);
  });
});

describe('positiveNumber', () => {
  it('falls back on missing, non-numeric or non-positive values', () => {
    expect(positiveNumber(undefined, 60)).toBe(60);
    expect(positiveNumber('abc', 60)).toBe(60);
    expect(positiveNumber('0', 60)).toBe(60);
    expect(positiveNumber('-5', 60)).toBe(60);
    expect(positiveNumber('120', 60)).toBe(120);
  });
});

describe('formatFriendly', () => {
  const now = new Date(2026, 10, 28, 15, 0, 0).getTime();
  it('uses relative day names and omits the current year', () => {
    expect(formatFriendly(new Date(2026, 10, 28, 9, 3).getTime(), now)).toBe('hoy, 09:03');
    expect(formatFriendly(new Date(2026, 10, 27, 23, 10).getTime(), now)).toBe('ayer, 23:10');
    expect(formatFriendly(new Date(2026, 9, 5, 8, 0).getTime(), now)).toBe('5 oct, 08:00');
    expect(formatFriendly(new Date(2025, 0, 2, 8, 0).getTime(), now)).toBe('2 ene 2025, 08:00');
    expect(formatFriendly('nope', now)).toBe('—');
  });
});
