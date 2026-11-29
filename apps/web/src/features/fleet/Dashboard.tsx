'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import type { Session } from '@simon/contracts';
import { STALE_AFTER_SECONDS } from '../../lib/config';
import { formatAge, formatFriendly, formatUtc, ageSeconds } from '../../lib/time';
import { useNow } from '../../lib/useNow';
import { FleetFilters } from './components/FleetFilters';
import { MapLegend } from './components/MapLegend';
import { ArrowLeft } from 'lucide-react';
import { SyncButton } from './components/SyncButton';
import { TopBar } from './components/TopBar';
import { RoadsBackdrop } from '../brand/RoadsBackdrop';
import { VehicleDetail } from './components/VehicleDetail';
import { VehicleList } from './components/VehicleList';
import { SimulationPanel } from './components/SimulationPanel';
import { createFleetData } from './fleetData';
import { accidentVehicles, alertedVehicles, canSeeAlerts, filterVehicles, holdTrack, NO_TRACK, sortByPriority, summarize, toVehicleViews, trackKey, type StatusFilter } from './fleetView';
import { canSimulate } from './simulation';
import { useAlertNotifications } from './useAlertNotifications';
import { useFleetSync } from './useFleetSync';
import { useVehicleHistory } from './useVehicleHistory';

// MapLibre touches `window`; load it on the client only.
const FleetMap = dynamic(() => import('./components/FleetMap'), { ssr: false, loading: () => <div className="map map--loading">Cargando mapa…</div> });

const NO_READINGS: never[] = [];

/** Scrolls so `el` starts right under the sticky top bar (its height varies when it wraps on narrow screens). */
function scrollBelowTopBar(el: HTMLElement | null): void {
  if (!el) return;
  const bar = document.querySelector('.topbar')?.getBoundingClientRect().height ?? 0;
  const top = el.getBoundingClientRect().top + window.scrollY - bar - 8;
  const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  window.scrollTo({ top: Math.max(top, 0), behavior: smooth ? 'smooth' : 'auto' });
}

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
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [query, setQuery] = useState('');
  const mapRef = useRef<HTMLElement>(null);

  const isAdmin = canSeeAlerts(session.role);
  const vehicles = useMemo(
    () => toVehicleViews(sync.snapshot, session.role, { nowMs: now, clockOffsetMs: sync.clockOffsetMs, staleAfterSeconds: STALE_AFTER_SECONDS }),
    [sync.snapshot, session.role, now, sync.clockOffsetMs],
  );
  const summary = summarize(vehicles);
  const listed = useMemo(() => filterVehicles(sortByPriority(vehicles), filter, query), [vehicles, filter, query]);
  const alerted = isAdmin ? alertedVehicles(vehicles) : [];
  const accidents = isAdmin ? accidentVehicles(vehicles) : [];
  const notifications = useAlertNotifications(alerted, accidents, sync.snapshot !== null);
  const selected = vehicles.find(v => v.id === selectedId) ?? null;
  const history = useVehicleHistory(data, selected?.id ?? null, rangeMinutes, selected?.latest?.recordedAt ?? null);
  // Same readings as the charts (no extra request). The path is a history snapshot: built once per
  // vehicle + range (from network data when it arrives) and not redrawn on every new reading;
  // the marker carries the live position. Readings of a previous vehicle/range are never used.
  const selectedKey = selected ? trackKey(selected.id, rangeMinutes) : null;
  const ownReadings = history.key === selectedKey ? history.readings : NO_READINGS;
  const [heldTrack, setHeldTrack] = useState(NO_TRACK);
  const nextTrack = holdTrack(heldTrack, selectedKey, selected?.id ?? null, ownReadings, history.key === selectedKey && history.source === 'network');
  if (nextTrack !== heldTrack) setHeldTrack(nextTrack); // adjust state during render (React pattern), no effect round-trip
  const track = nextTrack.track;
  const trackCachedAt = !nextTrack.complete && history.key === selectedKey && history.source === 'cache' ? history.cachedAt : null;
  // Selecting from the list/map/alerts must visibly lead somewhere: bring the map (top) into view,
  // with the detail right below it; scrolling to the detail would push the map off screen.
  const hadSelection = useRef(false);
  useEffect(() => {
    if (selectedId) { hadSelection.current = true; scrollBelowTopBar(mapRef.current); }
    else if (hadSelection.current) { hadSelection.current = false; window.scrollTo({ top: 0, behavior: 'smooth' }); }
  }, [selectedId]);
  const serverTime = sync.snapshot?.serverTime;
  const snapshotAge = serverTime ? ageSeconds(serverTime, now, sync.clockOffsetMs) : null;

  return (
    <div className="shell">
      <a className="skip" href="#contenido">Saltar al contenido</a>
      <TopBar role={session.role} status={sync.status} alerted={alerted} accidents={accidents} unread={notifications.unread}
        onBellOpen={notifications.markSeen} onSelectAlert={setSelectedId} onLogout={() => onLogout()} />
      {notifications.toast && (
        <div className="toast" role="status">
          <span>{notifications.toast}</span>
          <button type="button" className="ghost" onClick={notifications.dismissToast}>Cerrar</button>
        </div>
      )}
      <div className="frame">
        <aside className="sidebar" aria-labelledby="list-title">
          <h2 id="list-title" className="sidebar__title">Vehículos <span className="count">{summary.total}</span></h2>
          {selected && (
            <button type="button" className="backbtn" onClick={() => setSelectedId(null)}>
              <ArrowLeft size={16} aria-hidden="true" />Ver todos los vehículos
            </button>
          )}
          <FleetFilters vehicles={vehicles} filter={filter} query={query} showAlerts={isAdmin} onFilter={setFilter} onQuery={setQuery} />
          <div className="sidebar__scroll">
            <VehicleList vehicles={listed} selectedId={selectedId} onSelect={setSelectedId} />
          </div>
        </aside>

        <main id="contenido" tabIndex={-1}>
          <div className="band">
          <RoadsBackdrop />
          <header className="hero">
            <div className="hero__row">
              <h1>Centro de operaciones</h1>
              <SyncButton syncing={sync.syncing} onRefresh={sync.refresh} />
            </div>
            <p className={sync.source === 'cache' ? 'sync sync--cache' : 'sync'}>
              {serverTime ? (
                <>
                  {sync.source === 'cache' ? 'Mostrando datos guardados. ' : ''}
                  Última sincronización {formatAge(snapshotAge)} · <time dateTime={serverTime} title={formatUtc(serverTime)}>{formatFriendly(serverTime, now)}</time>
                </>
              ) : 'Sin datos sincronizados todavía.'}
            </p>
          </header>

          <section className="kpis" aria-label="Resumen de flota">
            <article className="kpi kpi--info">
              <small>Vehículos</small>
              <strong>{summary.total}</strong>
              <span className="kpi__hint">registrados en la flota</span>
            </article>
            <article className="kpi kpi--ok">
              <small>Reportando</small>
              <strong>{summary.reporting}<em>/ {summary.total}</em></strong>
              <span className="kpi__hint">con lectura de los últimos {STALE_AFTER_SECONDS} s</span>
            </article>
            <article className="kpi kpi--stale">
              <small>Datos obsoletos</small>
              <strong>{summary.stale}</strong>
              <span className="kpi__hint">sin reportar hace más de {STALE_AFTER_SECONDS} s</span>
            </article>
            {isAdmin && (
              <article className="kpi kpi--alert">
                <small>Alertas activas</small>
                <strong>{summary.alerts}</strong>
                <span className="kpi__hint">autonomía estimada menor a 60 min</span>
              </article>
            )}
            {isAdmin && (
              <article className="kpi kpi--accident">
                <small>Accidentes abiertos</small>
                <strong>{summary.accidents}</strong>
                <span className="kpi__hint">reportados y sin resolver</span>
              </article>
            )}
          </section>
          </div>

          <section ref={mapRef} className="panel map-panel" aria-labelledby="map-title">
            <h2 id="map-title">Ubicación de flota</h2>
            <FleetMap vehicles={vehicles} selectedId={selectedId} onSelect={setSelectedId} track={track} trackCachedAt={trackCachedAt} />
            <MapLegend showAlerts={isAdmin} showTrack={track.start !== null} />
            <p className="muted small">Posiciones de la última lectura conocida. El mapa base requiere conexión.</p>
          </section>
          <div className="detail-anchor">
            {selected
              ? <VehicleDetail vehicle={selected} history={history} rangeMinutes={rangeMinutes} onRangeChange={setRangeMinutes} staleAfterSeconds={STALE_AFTER_SECONDS} onClose={() => setSelectedId(null)} />
              : <section className="panel empty"><p><strong>Ningún vehículo seleccionado.</strong></p><p className="muted">Elige uno en la lista, en el mapa o desde las alertas para ver sus lecturas y su histórico de velocidad y combustible.</p></section>}
          </div>
          {canSimulate(session.role) && (
            <SimulationPanel session={session} vehicles={vehicles} selectedId={selectedId} online={sync.status !== 'offline'}
              onApplied={() => void sync.refresh()} onUnauthorized={handleUnauthorized} />
          )}
        </main>

      </div>
    </div>
  );
}
