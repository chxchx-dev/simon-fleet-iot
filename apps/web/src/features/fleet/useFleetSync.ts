'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '@simon/api-client';
import type { Session, Snapshot } from '@simon/contracts';
import { createFleetConnection } from '@simon/realtime';
import { API_BASE_URL, SYNC_INTERVAL_MS } from '../../lib/config';
import { type ConnectionStatus, type HubState, connectionStatus, toHubState } from './connection';
import type { FleetData } from './fleetData';
import { clockOffset } from './fleetView';

export interface FleetSync {
  snapshot: Snapshot | null;
  /** Where the snapshot on screen came from. */
  source: 'network' | 'cache' | null;
  clockOffsetMs: number;
  status: ConnectionStatus;
  /** True while a manual or automatic refresh request is in flight. */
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
    let lastOk = false;

    const cached = data.cachedSnapshot();
    setSnapshot(cached);
    setSource(cached ? 'cache' : null);
    setLastSyncOk(null);
    setBrowserOnline(navigator.onLine);

    async function sync(): Promise<void> {
      if (!alive) return;
      // Coalesce bursts of invalidations into at most one follow-up request.
      if (running) { pending = true; return; }
      running = true;
      setSyncing(true);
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
        if (alive) setSyncing(false);
        if (pending && alive) { pending = false; void sync(); }
      }
    }

    const connection = createFleetConnection(API_BASE_URL, session.token, () => void sync(), () => {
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
      connect();
      await sync();
      return alive && lastOk;
    };

    const onOnline = () => { setBrowserOnline(true); void sync(); connect(); };
    const onOffline = () => setBrowserOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    void sync();
    connect();
    const timer = setInterval(() => { void sync(); connect(); }, SYNC_INTERVAL_MS);

    return () => {
      alive = false;
      clearInterval(timer);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      void connection.stop().catch(() => {});
    };
  }, [session.token, data]);

  const refresh = useCallback(() => manual.current(), []);
  return { snapshot, source, clockOffsetMs: offset, syncing, refresh, status: connectionStatus({ browserOnline, hub, lastSyncOk }) };
}
