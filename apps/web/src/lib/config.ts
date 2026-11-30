// Runtime configuration. NEXT_PUBLIC_* values are inlined at build time, so they
// must be read with literal property access.

export function positiveNumber(raw: string | undefined, fallback: number): number {
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

export const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8080';

/** A vehicle whose latest reading is older than this is flagged as stale. */
export const STALE_AFTER_SECONDS = positiveNumber(process.env.NEXT_PUBLIC_STALE_AFTER_SECONDS, 60);

/**
 * Vector style without API key. OpenFreeMap serves OpenStreetMap data (ODbL) with
 * OpenMapTiles schema; attribution is rendered by MapLibre from the tile source.
 * Override with NEXT_PUBLIC_MAP_STYLE_URL if the public instance is unavailable.
 */
const MAP_STYLE_OVERRIDE = process.env.NEXT_PUBLIC_MAP_STYLE_URL;
export const MAP_STYLE_URLS = {
  light: MAP_STYLE_OVERRIDE ?? 'https://tiles.openfreemap.org/styles/positron',
  dark: MAP_STYLE_OVERRIDE ?? 'https://tiles.openfreemap.org/styles/dark',
} as const;

/** REST reconciliation interval; covers missed realtime events (no durable delivery). */
export const SYNC_INTERVAL_MS = 5000;
/** Poll period while the realtime link is up: realtime events already trigger refetches, so this only covers missed ones. */
export const SYNC_IDLE_INTERVAL_MS = 30_000;
/** After a realtime event, wait this long and refetch once: bursts (one event per vehicle reading) collapse into one request. */
export const SYNC_EVENT_DEBOUNCE_MS = 1_500;

/** Server limit for the history endpoint. */
export const HISTORY_MAX_POINTS = 500;

/**
 * Locally stored fleet data older than this is discarded instead of shown. Keeps
 * a device that was offline for days from presenting a stale picture as current.
 */
export const CACHE_MAX_AGE_MS = positiveNumber(process.env.NEXT_PUBLIC_CACHE_MAX_AGE_HOURS, 24) * 3_600_000;
