// URL of the API as seen from the device (LAN IP of the host for a physical phone).
export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://10.0.2.2:8080';
/** A vehicle without a reading for this long is shown as stale. */
export const STALE_AFTER_SECONDS = Number(process.env.EXPO_PUBLIC_STALE_AFTER_SECONDS ?? 60);
export const SYNC_INTERVAL_MS = 5000;
/** Poll period while the realtime link is up: realtime events already trigger refetches, so this only covers missed ones. */
export const SYNC_IDLE_INTERVAL_MS = 30_000;
/** After a realtime event, wait this long and refetch once: bursts (one event per vehicle reading) collapse into one request. */
export const SYNC_EVENT_DEBOUNCE_MS = 1_500;
/** Cached data older than this is discarded instead of shown offline. */
export const CACHE_MAX_AGE_MS = Number(process.env.EXPO_PUBLIC_CACHE_MAX_AGE_HOURS ?? 24) * 3_600_000;
/** Server maximum; the same readings feed the charts and the map path. */
export const HISTORY_LIMIT = 500;
