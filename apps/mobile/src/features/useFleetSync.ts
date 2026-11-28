import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import type { Session, Snapshot } from '@simon/contracts';
import { ApiError, createApi } from '@simon/api-client';
import { createFleetConnection } from '@simon/realtime';
import { API_URL, SYNC_EVENT_DEBOUNCE_MS, SYNC_IDLE_INTERVAL_MS, SYNC_INTERVAL_MS } from '../lib/config';
import { pollIsDue } from '../lib/syncPolicy';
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
export interface FleetSync extends FleetState {
  syncing: boolean;
  /** Manual refresh: retries the realtime link and re-fetches over REST. Resolves true on success. */
  refresh(): Promise<boolean>;
}

export function useFleetSync(session: Session, onUnauthorized: () => void): FleetSync {
  const [syncing, setSyncing] = useState(false);
  const manual = useRef<() => Promise<boolean>>(async () => false);
  const [state, setState] = useState<FleetState>({ snapshot: null, link: 'reconnecting', syncedAt: null, fromCache: false });
  const unauthorized = useRef(onUnauthorized);
  unauthorized.current = onUnauthorized;

  useEffect(() => {
    let alive = true;
    let busy = false;
    let inflight: Promise<void> = Promise.resolve();
    let lastOk = false;
    let lastAttempt = 0;
    let debounce: ReturnType<typeof setTimeout> | null = null;
    const api = createApi(API_URL, session.token);
    const key = snapshotKey(session.userId, session.role);

    void readCache<Snapshot>(key).then((c) => {
      if (alive && c) setState((s) => (s.snapshot ? s : { snapshot: c.data, link: 'offline', syncedAt: c.savedAt, fromCache: true }));
    });

    function sync(): Promise<void> {
      if (!alive) return Promise.resolve();
      if (busy) return inflight;
      busy = true;
      lastAttempt = Date.now();
      inflight = run();
      return inflight;
    }

    async function run() {
      lastOk = false;
      try {
        const data = await api.snapshot();
        if (!alive) return;
        lastOk = true;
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

    // A realtime event only says "something changed": wait so a burst becomes one refetch, and skip it in the background.
    const onInvalidation = () => {
      if (debounce) return;
      debounce = setTimeout(() => { debounce = null; if (AppState.currentState === 'active') void sync(); }, SYNC_EVENT_DEBOUNCE_MS);
    };

    const hub = createFleetConnection(API_URL, session.token, onInvalidation, (connected) => {
      if (alive) setState((s) => ({ ...s, link: connected ? 'live' : 'reconnecting' }));
    });
    const connect = () => {
      if (alive && hub.state === 'Disconnected') {
        hub.start().then(() => alive && setState((s) => ({ ...s, link: 'live' }))).catch(() => alive && setState((s) => ({ ...s, link: 'offline' })));
      }
    };

    // Only a refresh the user asked for drives the visible "syncing" state; background syncs stay silent.
    manual.current = async () => {
      if (!alive) return false;
      setSyncing(true);
      try { connect(); await sync(); return alive && lastOk; } finally { if (alive) setSyncing(false); }
    };

    void sync();
    connect();
    const timer = setInterval(() => {
      connect();
      const linkUp = hub.state === 'Connected';
      if (pollIsDue({ hidden: AppState.currentState !== 'active', linkUp, sinceLastMs: Date.now() - lastAttempt, fallbackMs: SYNC_INTERVAL_MS, idleMs: SYNC_IDLE_INTERVAL_MS })) void sync();
    }, SYNC_INTERVAL_MS);
    const appState = AppState.addEventListener('change', (next) => { if (next === 'active') { void sync(); connect(); } });
    return () => {
      alive = false;
      clearInterval(timer);
      if (debounce) clearTimeout(debounce);
      appState.remove();
      void hub.stop().catch(() => {});
    };
  }, [session.token, session.userId, session.role]);

  const refresh = useCallback(() => manual.current(), []);
  return { ...state, syncing, refresh };
}
