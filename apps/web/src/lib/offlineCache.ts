// Versioned, expiring cache entries on top of a Storage-like object. Pure logic:
// the storage and the clock are injected so behaviour is testable without a browser.

export interface CacheEntry<T> {
  v: 1;
  /** Epoch milliseconds when the entry was written (device clock). */
  savedAt: number;
  data: T;
}

/** The subset of the Web Storage API used here. */
export interface KeyValueStore {
  readonly length: number;
  key(index: number): string | null;
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function readEntry<T>(store: KeyValueStore, key: string, nowMs: number, maxAgeMs: number): CacheEntry<T> | null {
  try {
    const raw = store.getItem(key);
    if (raw === null) return null;
    const entry = JSON.parse(raw) as Partial<CacheEntry<T>> | null;
    if (!entry || entry.v !== 1 || typeof entry.savedAt !== 'number' || !('data' in entry)) {
      store.removeItem(key);
      return null;
    }
    // A savedAt in the future means the device clock moved back: do not trust it.
    if (entry.savedAt > nowMs || nowMs - entry.savedAt > maxAgeMs) {
      store.removeItem(key);
      return null;
    }
    return entry as CacheEntry<T>;
  } catch {
    return null;
  }
}

/**
 * Writes an entry. On quota errors the oldest entries under `evictPrefix` are
 * dropped one at a time and the write is retried; returns false if it still
 * does not fit (the app keeps working from the network).
 */
export function writeEntry<T>(store: KeyValueStore, key: string, data: T, nowMs: number, evictPrefix: string): boolean {
  const payload = JSON.stringify({ v: 1, savedAt: nowMs, data } satisfies CacheEntry<T>);
  for (;;) {
    try {
      store.setItem(key, payload);
      return true;
    } catch {
      if (!evictOldest(store, evictPrefix, key)) return false;
    }
  }
}

function evictOldest(store: KeyValueStore, prefix: string, keep: string): boolean {
  let oldestKey: string | null = null;
  let oldestAt = Infinity;
  for (let i = 0; i < store.length; i++) {
    const k = store.key(i);
    if (!k || k === keep || !k.startsWith(prefix)) continue;
    let savedAt = 0;
    try {
      savedAt = (JSON.parse(store.getItem(k) ?? 'null') as Partial<CacheEntry<unknown>> | null)?.savedAt ?? 0;
    } catch {
      /* Unreadable entries are the first to go. */
    }
    if (savedAt < oldestAt) { oldestAt = savedAt; oldestKey = k; }
  }
  if (oldestKey === null) return false;
  store.removeItem(oldestKey);
  return true;
}

/** Removes every key that starts with `prefix`. */
export function clearPrefix(store: KeyValueStore, prefix: string): void {
  const doomed: string[] = [];
  for (let i = 0; i < store.length; i++) {
    const k = store.key(i);
    if (k?.startsWith(prefix)) doomed.push(k);
  }
  for (const k of doomed) store.removeItem(k);
}
