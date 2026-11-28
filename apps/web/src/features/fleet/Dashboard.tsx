'use client';
import { useCallback, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import type { Session } from '@simon/contracts';
import { STALE_AFTER_SECONDS } from '../../lib/config';
import { formatAge, formatLocal, formatUtc, ageSeconds } from '../../lib/time';
import { useNow } from '../../lib/useNow';
import { AlertsPanel } from './components/AlertsPanel';
import { ConnectionBadge } from './components/ConnectionBadge';
import { VehicleDetail } from './components/VehicleDetail';
import { VehicleList } from './components/VehicleList';
import { createFleetData } from './fleetData';
import { canSeeAlerts, summarize, toVehicleViews } from './fleetView';
import { useFleetSync } from './useFleetSync';
import { useVehicleHistory } from './useVehicleHistory';

// MapLibre touches `window`; load it on the client only.
const FleetMap = dynamic(() => import('./components/FleetMap'), { ssr: false, loading: () => <div className="map map--loading">Cargando mapa…</div> });

const ROLE_LABEL = { Admin: 'Administrador', Operator: 'Operador' } as const;

interface Props {
  session: Session;
  onLogout(reason?: string): void;
}

export default function Dashboard({ session, onLogout }: Props) {
  const data = useMemo(() => createFleetData(session), [session]);
  const handleUnauthorized = useCallback(() => onLogout('Tu sesión expiró o fue revocada. Inicia sesión de nuevo.'), [onLogout]);
  const sync = useFleetSync(session, data, handleUnauthorized);
  const now = useNow();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [rangeMinutes, setRangeMinutes] = useState(60);

  const isAdmin = canSeeAlerts(session.role);
  const vehicles = useMemo(
    () => toVehicleViews(sync.snapshot, session.role, { nowMs: now, clockOffsetMs: sync.clockOffsetMs, staleAfterSeconds: STALE_AFTER_SECONDS }),
    [sync.snapshot, session.role, now, sync.clockOffsetMs],
  );
  const summary = summarize(vehicles);
  const selected = vehicles.find(v => v.id === selectedId) ?? null;
  const history = useVehicleHistory(data, selected?.id ?? null, rangeMinutes, selected?.latest?.recordedAt ?? null);
  const serverTime = sync.snapshot?.serverTime;
  const snapshotAge = serverTime ? ageSeconds(serverTime, now, sync.clockOffsetMs) : null;

  return (
    <div className="app">
      <a className="skip" href="#contenido">Saltar al contenido</a>
      <header className="topbar">
        <div>
          <small className="brand">SIMON / FLEET MONITOR</small>
          <h1>Centro de operaciones</h1>
        </div>
        <div className="topbar__side">
          <ConnectionBadge status={sync.status} />
          <span className="role">{ROLE_LABEL[session.role]}</span>
          <button type="button" onClick={() => onLogout()}>Cerrar sesión</button>
        </div>
      </header>

      <main id="contenido" tabIndex={-1}>
        <p className={sync.source === 'cache' ? 'sync sync--cache' : 'sync'}>
          {serverTime ? (
            <>
              {sync.source === 'cache' ? 'Mostrando datos guardados. ' : ''}
              Última sincronización con el servidor {formatAge(snapshotAge)}: <time dateTime={serverTime}>{formatUtc(serverTime)}</time> (local {formatLocal(serverTime)})
            </>
          ) : 'Sin datos sincronizados todavía.'}
        </p>

        <section className="metrics" aria-label="Resumen de flota">
          <article className="tile"><small>Vehículos</small><strong>{summary.total}</strong></article>
          <article className="tile"><small>Reportando</small><strong>{summary.reporting}</strong></article>
          <article className="tile"><small>Datos obsoletos (&gt;{STALE_AFTER_SECONDS} s)</small><strong>{summary.stale}</strong></article>
          {isAdmin && <article className="tile tile--alert"><small>Alertas activas</small><strong>{summary.alerts}</strong></article>}
        </section>

        <div className="layout">
          <section className="panel layout__list" aria-labelledby="list-title">
            <h2 id="list-title">Vehículos</h2>
            <VehicleList vehicles={vehicles} selectedId={selectedId} onSelect={setSelectedId} />
          </section>

          <div className="layout__main">
            <section className="panel" aria-labelledby="map-title">
              <h2 id="map-title">Ubicación de flota</h2>
              <FleetMap vehicles={vehicles} selectedId={selectedId} onSelect={setSelectedId} />
              <p className="muted small">Posiciones de la última lectura conocida. El mapa base requiere conexión.</p>
            </section>
            {selected
              ? <VehicleDetail vehicle={selected} history={history} rangeMinutes={rangeMinutes} onRangeChange={setRangeMinutes} staleAfterSeconds={STALE_AFTER_SECONDS} />
              : <section className="panel"><p className="muted">Selecciona un vehículo en la lista o en el mapa para ver su histórico de velocidad y combustible.</p></section>}
            {isAdmin && <AlertsPanel vehicles={vehicles} onSelect={setSelectedId} />}
          </div>
        </div>
      </main>
    </div>
  );
}
