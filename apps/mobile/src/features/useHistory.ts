import { useEffect, useState } from 'react';
import type { Session, Telemetry } from '@simon/contracts';
import { createApi } from '@simon/api-client';
import { API_URL, HISTORY_LIMIT, SYNC_INTERVAL_MS } from '../lib/config';
import { historyKey, readCache, writeCache } from '../lib/cache';

export interface HistoryState {
  /** Vehicle the points belong to; null until something is loaded. */
  vehicleId: string | null;
  points: Telemetry[]; savedAt: number | null; fromCache: boolean;
}

const EMPTY: HistoryState = { vehicleId: null, points: [], savedAt: null, fromCache: false };

/** Latest readings of one vehicle (none when `vehicleId` is null); falls back to the cached copy when the API is unreachable. */
export function useHistory(session: Session, vehicleId: string | null, refreshToken: number): HistoryState {
  const [state, setState] = useState<HistoryState>(EMPTY);

  useEffect(() => {
    setState(EMPTY);
    if (!vehicleId) return;
    let alive = true;
    const key = historyKey(session.userId, session.role, vehicleId);
    void readCache<Telemetry[]>(key).then((c) => {
      if (alive && c) setState((s) => (s.points.length ? s : { vehicleId, points: c.data, savedAt: c.savedAt, fromCache: true }));
    });
    return () => { alive = false; };
  }, [session.userId, session.role, vehicleId]);

  useEffect(() => {
    if (!vehicleId) return;
    let alive = true;
    const key = historyKey(session.userId, session.role, vehicleId);
    createApi(API_URL, session.token)
      .history(vehicleId, { limit: HISTORY_LIMIT })
      .then((points) => {
        if (!alive) return;
        setState({ vehicleId, points, savedAt: Date.now(), fromCache: false });
        void writeCache(key, points);
      })
      .catch(() => alive && setState((s) => ({ ...s, fromCache: s.points.length > 0 })));
    return () => { alive = false; };
  }, [session.token, session.userId, session.role, vehicleId, Math.floor(refreshToken / (SYNC_INTERVAL_MS * 3))]);

  return state;
}
