import { createApi } from '@simon/api-client';
import type { Session, Snapshot, Telemetry } from '@simon/contracts';
import { API_BASE_URL, CACHE_MAX_AGE_MS, HISTORY_MAX_POINTS } from '../../lib/config';
import { type KeyValueStore, clearPrefix, readEntry, writeEntry } from '../../lib/offlineCache';

// Single data-access module for the dashboard. Every read goes through here so
// that caching policy (expiry, storage backend, identity checks) can change in
// one place. The API is the source of truth and re-authorizes every request; the
// local copy is only a last-known snapshot for the same user and role.

export interface HistoryRange {
  /** Minutes back from now. */
  minutes: number;
}

export interface FleetData {
  snapshot(): Promise<Snapshot>;
  history(vehicleId: string, range: HistoryRange): Promise<Telemetry[]>;
  cachedSnapshot(): Snapshot | null;
  cachedHistory(vehicleId: string, range: HistoryRange): { readings: Telemetry[]; savedAt: number } | null;
}

const PREFIX = 'simon:';
const scope = (s: Session) => `${PREFIX}snapshot:${s.userId}:${s.role}`;
const historyKey = (s: Session, vehicleId: string, range: HistoryRange) => `${scope(s)}:history:${vehicleId}:${range.minutes}`;

/** localStorage, or null when unavailable (private mode, disabled storage). */
function store(): KeyValueStore | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

function read<T>(key: string): { data: T; savedAt: number } | null {
  const s = store();
  const entry = s ? readEntry<T>(s, key, Date.now(), CACHE_MAX_AGE_MS) : null;
  return entry ? { data: entry.data, savedAt: entry.savedAt } : null;
}

function write(key: string, value: unknown): void {
  const s = store();
  if (s) writeEntry(s, key, value, Date.now(), `${PREFIX}snapshot:`);
}

export function createFleetData(session: Session, baseUrl = API_BASE_URL): FleetData {
  const api = createApi(baseUrl, session.token);
  return {
    async snapshot() {
      const data = await api.snapshot();
      write(scope(session), data);
      return data;
    },
    async history(vehicleId, range) {
      const from = new Date(Date.now() - range.minutes * 60_000).toISOString();
      const data = await api.history(vehicleId, { from, limit: HISTORY_MAX_POINTS });
      write(historyKey(session, vehicleId, range), data);
      return data;
    },
    cachedSnapshot: () => read<Snapshot>(scope(session))?.data ?? null,
    cachedHistory: (vehicleId, range) => {
      const hit = read<Telemetry[]>(historyKey(session, vehicleId, range));
      return hit ? { readings: hit.data, savedAt: hit.savedAt } : null;
    },
  };
}

const IDENTITY_KEY = `${PREFIX}identity`;

/**
 * Binds local fleet data to one identity (user + role, never the token). If data
 * from another identity is present, e.g. the previous tab closed without logout,
 * it is wiped before the new session can read anything.
 */
export function claimFleetData(session: Session): void {
  const identity = `${session.userId}:${session.role}`;
  try {
    if (localStorage.getItem(IDENTITY_KEY) !== identity) {
      clearFleetData();
      localStorage.setItem(IDENTITY_KEY, identity);
    }
  } catch {
    /* Storage unavailable. */
  }
}

/** Removes every locally stored fleet record. Called on logout and identity change. */
export function clearFleetData(): void {
  const s = store();
  if (s) clearPrefix(s, PREFIX);
}
