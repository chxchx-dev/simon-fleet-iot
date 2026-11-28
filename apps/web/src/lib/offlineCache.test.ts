import { describe, expect, it } from 'vitest';
import { type KeyValueStore, clearPrefix, readEntry, writeEntry } from './offlineCache';

/** In-memory Storage with an optional byte budget to simulate quota errors. */
function memoryStore(maxChars = Infinity): KeyValueStore & { dump(): Record<string, string> } {
  const map = new Map<string, string>();
  const used = () => [...map.values()].reduce((n, v) => n + v.length, 0);
  return {
    get length() { return map.size; },
    key: i => [...map.keys()][i] ?? null,
    getItem: k => map.get(k) ?? null,
    setItem(k, v) {
      const next = used() - (map.get(k)?.length ?? 0) + v.length;
      if (next > maxChars) throw new DOMException('full', 'QuotaExceededError');
      map.set(k, v);
    },
    removeItem: k => void map.delete(k),
    dump: () => Object.fromEntries(map),
  };
}

const HOUR = 3_600_000;

describe('offline cache entries', () => {
  it('round-trips data with its save time', () => {
    const s = memoryStore();
    expect(writeEntry(s, 'k', { a: 1 }, 1000, 'k')).toBe(true);
    expect(readEntry(s, 'k', 2000, HOUR)).toEqual({ v: 1, savedAt: 1000, data: { a: 1 } });
  });

  it('expires entries older than the max age and removes them', () => {
    const s = memoryStore();
    writeEntry(s, 'k', 1, 0, 'k');
    expect(readEntry(s, 'k', HOUR + 1, HOUR)).toBeNull();
    expect(s.getItem('k')).toBeNull();
  });

  it('rejects entries saved in the future (device clock moved back)', () => {
    const s = memoryStore();
    writeEntry(s, 'k', 1, 5000, 'k');
    expect(readEntry(s, 'k', 1000, HOUR)).toBeNull();
  });

  it('discards malformed, legacy or foreign-version values', () => {
    const s = memoryStore();
    for (const raw of ['not json', '{"foo":1}', '{"v":2,"savedAt":1,"data":1}', '{"v":1,"data":1}', 'null']) {
      s.setItem('k', raw);
      expect(readEntry(s, 'k', 10, HOUR)).toBeNull();
    }
  });

  it('keeps null as valid data', () => {
    const s = memoryStore();
    writeEntry(s, 'k', null, 1, 'k');
    expect(readEntry(s, 'k', 2, HOUR)?.data).toBeNull();
  });
});

describe('quota handling', () => {
  it('evicts the oldest entries under the prefix until the new one fits', () => {
    const s = memoryStore(260);
    const blob = 'x'.repeat(40);
    writeEntry(s, 'p:old', blob, 1, 'p:');
    writeEntry(s, 'p:mid', blob, 2, 'p:');
    expect(writeEntry(s, 'p:new', blob.repeat(3), 3, 'p:')).toBe(true);
    expect(s.getItem('p:old')).toBeNull();
    expect(s.getItem('p:new')).not.toBeNull();
  });

  it('never evicts keys outside the prefix and reports failure when nothing fits', () => {
    const s = memoryStore(120);
    s.setItem('other', 'y'.repeat(100));
    expect(writeEntry(s, 'p:new', 'x'.repeat(100), 1, 'p:')).toBe(false);
    expect(s.getItem('other')).not.toBeNull();
  });
});

describe('clearPrefix', () => {
  it('removes only matching keys', () => {
    const s = memoryStore();
    s.setItem('p:a', '1'); s.setItem('p:b', '2'); s.setItem('keep', '3');
    clearPrefix(s, 'p:');
    expect(Object.keys(s.dump())).toEqual(['keep']);
  });
});
