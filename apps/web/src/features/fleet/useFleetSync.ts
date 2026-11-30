'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '@simon/api-client';
import type { Session, Snapshot } from '@simon/contracts';
import { createFleetConnection } from '@simon/realtime';
import { API_BASE_URL, SYNC_EVENT_DEBOUNCE_MS, SYNC_IDLE_INTERVAL_MS, SYNC_INTERVAL_MS } from '../../lib/config';
import { type ConnectionStatus, type HubState, connectionStatus, toHubState } from './connection';
import type { FleetData } from './fleetData';
import { clockOffset } from './fleetView';
import { pollIsDue } from './syncPolicy';

export interface FleetSync {
  snapshot: Snapshot | null;
  /** Where the snapshot on screen came from. */
  source: 'network' | 'cache' | null;
  clockOffsetMs: number;
  status: ConnectionStatus;
  /** True only while a refresh the user asked for is in flight; background syncs stay silent. */
  syncing: boolean;
  /** Manual refresh: re-fetches over REST (re-authorized) and retries the realtime link. */
  refresh(): Promise<boolean>;
}

/**
 * Keeps the snapshot in sync. Realtime events are invalidations only: on every
 * event, reconnect, `online` event and poll tick the client re-fetches over REST,
 * where the backend authorizes again. A 401 ends the session.
 */
export function useFleetSync(session: Session, data: FleetData, onUnauthorized: () => void): FleetSync {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [source, setSource] = useState<FleetSync['source']>(null);
  const [offset, setOffset] = useState(0);
  const [hub, setHub] = useState<HubState>('connecting');
  const [lastSyncOk, setLastSyncOk] = useState<boolean | null>(null);
  const [browserOnline, setBrowserOnline] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const manual = useRef<() => Promise<boolean>>(async () => false);
  const unauthorized = useRef(onUnauthorized);
  unauthorized.current = onUnauthorized;

  useEffect(() => {
    let alive = true;
    let running = false;
    let pending = false;
    let inflight: Promise<void> = Promise.resolve();
    let lastOk = false;
    let lastAttempt = 0;
    let debounce: ReturnType<typeof setTimeout> | null = null;

    const cached = data.cachedSnapshot();
    setSnapshot(cached);
    setSource(cached ? 'cache' : null);
    setLastSyncOk(null);
    setBrowserOnline(navigator.onLine);

    function sync(): Promise<void> {
      if (!alive) return Promise.resolve();
      // Coalesce bursts of invalidations into at most one follow-up request.
      if (running) { pending = true; return inflight; }
      running = true;
      lastAttempt = Date.now();
      inflight = run();
      return inflight;
    }

    async function run(): Promise<void> {
      try {
        lastOk = false;
        const next = await data.snapshot();
        lastOk = true;
        if (!alive) return;
        setSnapshot(next);
        setSource('network');
        setOffset(clockOffset(next.serverTime, Date.now()));
        setLastSyncOk(true);
      } catch (error) {
        if (!alive) return;
        if (error instanceof ApiError && error.status === 401) { alive = false; unauthorized.current(); return; }
        setLastSyncOk(false);
      } finally {
        running = false;
        if (pending && alive) { pending = false; void sync(); }
      }
    }

    // A realtime event only says "something changed". Wait a moment so a burst becomes one refetch,
    // and skip it while the page is hidden (it catches up when visible again).
    function onInvalidation() {
      if (debounce) return;
      debounce = setTimeout(() => { debounce = null; if (!document.hidden) void sync(); }, SYNC_EVENT_DEBOUNCE_MS);
    }

    const connection = createFleetConnection(API_BASE_URL, session.token, onInvalidation, () => {
      if (alive) setHub(toHubState(String(connection.state)));
    });
    function connect() {
      if (!alive || toHubState(String(connection.state)) !== 'disconnected') return;
      setHub('connecting');
      connection.start().then(
        () => { if (alive) { setHub('connected'); void sync(); } },
        () => { if (alive) setHub('disconnected'); },
      );
    }

    manual.current = async () => {
      if (!alive) return false;
      setSyncing(true);
      try {
        connect();
        await sync();
        return alive && lastOk;
      } finally {
        if (alive) setSyncing(false);
      }
    };

    const onOnline = () => { setBrowserOnline(true); void sync(); connect(); };
    const onOffline = () => setBrowserOnline(false);
    const onVisible = () => { if (!document.hidden) { void sync(); connect(); } };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    document.addEventListener('visibilitychange', onVisible);

    void sync();
    connect();
    const timer = setInterval(() => {
      connect();
      const linkUp = toHubState(String(connection.state)) === 'connected';
      if (pollIsDue({ hidden: document.hidden, linkUp, sinceLastMs: Date.now() - lastAttempt, fallbackMs: SYNC_INTERVAL_MS, idleMs: SYNC_IDLE_INTERVAL_MS })) void sync();
    }, SYNC_INTERVAL_MS);

    return () => {
      alive = false;
      clearInterval(timer);
      if (debounce) clearTimeout(debounce);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      void connection.stop().catch(() => {});
    };
  }, [session.token, data]);

  const refresh = useCallback(() => manual.current(), []);
  return { snapshot, source, clockOffsetMs: offset, syncing, refresh, status: connectionStatus({ browserOnline, hub, lastSyncOk }) };
}
