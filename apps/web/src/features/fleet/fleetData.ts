import { createApi } from '@simon/api-client';
import type { Session, Snapshot, Telemetry } from '@simon/contracts';
import { API_BASE_URL, HISTORY_MAX_POINTS } from '../../lib/config';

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
  cachedHistory(vehicleId: string, range: HistoryRange): Telemetry[] | null;
}

const PREFIX = 'simon:';
const scope = (s: Session) => `${PREFIX}snapshot:${s.userId}:${s.role}`;
const historyKey = (s: Session, vehicleId: string, range: HistoryRange) => `${scope(s)}:history:${vehicleId}:${range.minutes}`;

function read<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') as T | null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* Quota exceeded or storage disabled: keep working from the network. */
  }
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
    cachedSnapshot: () => read<Snapshot>(scope(session)),
    cachedHistory: (vehicleId, range) => read<Telemetry[]>(historyKey(session, vehicleId, range)),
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
  try {
    for (const key of Object.keys(localStorage)) if (key.startsWith(PREFIX)) localStorage.removeItem(key);
  } catch {
    /* Storage unavailable. */
  }
}
