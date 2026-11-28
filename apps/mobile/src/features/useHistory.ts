import { useEffect, useState } from 'react';
import type { Session, Telemetry } from '@simon/contracts';
import { createApi } from '@simon/api-client';
import { API_URL, HISTORY_LIMIT, SYNC_INTERVAL_MS } from '../lib/config';
import { historyKey, readCache, writeCache } from '../lib/cache';

export interface HistoryState { points: Telemetry[]; savedAt: number | null; fromCache: boolean }

/** Latest readings of one vehicle; falls back to the cached copy when the API is unreachable. */
export function useHistory(session: Session, vehicleId: string, refreshToken: number): HistoryState {
  const [state, setState] = useState<HistoryState>({ points: [], savedAt: null, fromCache: false });

  useEffect(() => {
    let alive = true;
    const key = historyKey(session.userId, session.role, vehicleId);
    setState({ points: [], savedAt: null, fromCache: false });
    void readCache<Telemetry[]>(key).then((c) => {
      if (alive && c) setState((s) => (s.points.length ? s : { points: c.data, savedAt: c.savedAt, fromCache: true }));
    });
    return () => { alive = false; };
  }, [session.userId, session.role, vehicleId]);

  useEffect(() => {
    let alive = true;
    const key = historyKey(session.userId, session.role, vehicleId);
    createApi(API_URL, session.token)
      .history(vehicleId, { limit: HISTORY_LIMIT })
      .then((points) => {
        if (!alive) return;
        setState({ points, savedAt: Date.now(), fromCache: false });
        void writeCache(key, points);
      })
      .catch(() => alive && setState((s) => ({ ...s, fromCache: s.points.length > 0 })));
    return () => { alive = false; };
  }, [session.token, session.userId, session.role, vehicleId, Math.floor(refreshToken / (SYNC_INTERVAL_MS * 3))]);

  return state;
}
