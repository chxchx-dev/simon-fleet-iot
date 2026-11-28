import { useEffect, useRef, useState } from 'react';
import type { Session, Snapshot } from '@simon/contracts';
import { ApiError, createApi } from '@simon/api-client';
import { createFleetConnection } from '@simon/realtime';
import { API_URL, SYNC_INTERVAL_MS } from '../lib/config';
import { readCache, snapshotKey, writeCache } from '../lib/cache';

export type Link = 'live' | 'reconnecting' | 'offline';

export interface FleetState {
  snapshot: Snapshot | null;
  link: Link;
  /** Device time of the last successful sync, or of the cached copy being shown. */
  syncedAt: number | null;
  fromCache: boolean;
}

/** Snapshot + SignalR invalidations + polling fallback. WS events carry no data: we refetch. */
export function useFleetSync(session: Session, onUnauthorized: () => void): FleetState {
  const [state, setState] = useState<FleetState>({ snapshot: null, link: 'reconnecting', syncedAt: null, fromCache: false });
  const unauthorized = useRef(onUnauthorized);
  unauthorized.current = onUnauthorized;

  useEffect(() => {
    let alive = true;
    let busy = false;
    const api = createApi(API_URL, session.token);
    const key = snapshotKey(session.userId, session.role);

    void readCache<Snapshot>(key).then((c) => {
      if (alive && c) setState((s) => (s.snapshot ? s : { snapshot: c.data, link: 'offline', syncedAt: c.savedAt, fromCache: true }));
    });

    async function sync() {
      if (!alive || busy) return;
      busy = true;
      try {
        const data = await api.snapshot();
        if (!alive) return;
        setState((s) => ({ ...s, snapshot: data, syncedAt: Date.now(), fromCache: false, link: s.link === 'offline' ? 'reconnecting' : s.link }));
        void writeCache(key, data);
      } catch (e) {
        if (!alive) return;
        if (e instanceof ApiError && (e.status === 401 || e.status === 403)) unauthorized.current();
        else setState((s) => ({ ...s, link: 'offline', fromCache: s.snapshot !== null }));
      } finally {
        busy = false;
      }
    }

    const hub = createFleetConnection(API_URL, session.token, () => void sync(), (connected) => {
      if (alive) setState((s) => ({ ...s, link: connected ? 'live' : 'reconnecting' }));
    });
    const connect = () => {
      if (alive && hub.state === 'Disconnected') {
        hub.start().then(() => alive && setState((s) => ({ ...s, link: 'live' }))).catch(() => alive && setState((s) => ({ ...s, link: 'offline' })));
      }
    };

    void sync();
    connect();
    const timer = setInterval(() => { void sync(); connect(); }, SYNC_INTERVAL_MS);
    return () => { alive = false; clearInterval(timer); void hub.stop().catch(() => {}); };
  }, [session.token, session.userId, session.role]);

  return state;
}
