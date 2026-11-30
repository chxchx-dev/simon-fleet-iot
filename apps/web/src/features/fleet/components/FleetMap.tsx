'use client';
import { useEffect, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import { LocateFixed, LocateOff } from 'lucide-react';
import { MAP_STYLE_URLS } from '../../../lib/config';
import { useTheme } from '../../../lib/theme';
import { STATUS_LABEL, shouldRecenter, type VehicleView } from '../fleetView';

const SELECTED_ZOOM = 15;
const FOLLOW_DURATION_MS = 600;
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const DEFAULT_CENTER: [number, number] = [-74.085, 4.65];

interface Props {
  vehicles: VehicleView[];
  selectedId: string | null;
  onSelect(id: string): void;
}

function describe(v: VehicleView): string {
  return `${v.plate}: ${STATUS_LABEL[v.status]}`;
}

export default function FleetMap({ vehicles, selectedId, onSelect }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const markers = useRef(new Map<string, { marker: maplibregl.Marker; el: HTMLButtonElement }>());
  const fitted = useRef(false);
  const select = useRef(onSelect);
  select.current = onSelect;
  const [mapError, setMapError] = useState(false);
  const theme = useTheme();
  const themeRef = useRef(theme);
  themeRef.current = theme;
  // Camera follow is opt-in (button): by default the map never moves on its own. Once on, it
  // keeps the vehicle in view until the user moves the map by hand.
  const [following, setFollowing] = useState(false);
  const followingRef = useRef(following);
  followingRef.current = following;

  useEffect(() => {
    if (!container.current) return;
    const m = new maplibregl.Map({ container: container.current, style: MAP_STYLE_URLS[themeRef.current], center: DEFAULT_CENTER, zoom: 11, attributionControl: { compact: true } });
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    // Style/tiles unreachable before the first render (e.g. offline): explain instead of a blank box.
    m.on('error', () => { if (!m.isStyleLoaded()) setMapError(true); });
    m.on('load', () => setMapError(false));
    // Only gestures and controls carry `originalEvent`; our own easeTo/flyTo/fitBounds do not.
    m.on('movestart', e => { if (e.originalEvent) setFollowing(false); });
    map.current = m;
    const current = markers.current;
    return () => {
      current.forEach(x => x.marker.remove());
      current.clear();
      m.remove();
      map.current = null;
      fitted.current = false;
    };
  }, []);

  // Swap the base style on theme change; DOM markers are unaffected.
  const appliedTheme = useRef(theme);
  useEffect(() => {
    if (appliedTheme.current === theme) return;
    appliedTheme.current = theme;
    map.current?.setStyle(MAP_STYLE_URLS[theme], { diff: false });
  }, [theme]);

  // Incremental marker updates keyed by vehicle id (no full re-creation per sync).
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const seen = new Set<string>();
    for (const v of vehicles) {
      if (!v.latest) continue;
      seen.add(v.id);
      let entry = markers.current.get(v.id);
      if (!entry) {
        const el = document.createElement('button');
        el.type = 'button';
        el.className = 'marker';
        el.addEventListener('click', () => select.current(v.id));
        entry = { el, marker: new maplibregl.Marker({ element: el }).setLngLat([v.latest.longitude, v.latest.latitude]).addTo(m) };
        markers.current.set(v.id, entry);
      }
      entry.marker.setLngLat([v.latest.longitude, v.latest.latitude]);
      // MapLibre owns the element's positioning classes; state goes in data attributes.
      entry.el.dataset.status = v.status;
      entry.el.setAttribute('aria-label', describe(v));
      entry.el.setAttribute('aria-pressed', String(v.id === selectedId));
      entry.el.title = describe(v);
      entry.el.textContent = v.plate;
    }
    for (const [id, entry] of markers.current) {
      if (!seen.has(id)) { entry.marker.remove(); markers.current.delete(id); }
    }
    if (!fitted.current && seen.size > 0) {
      const bounds = new maplibregl.LngLatBounds();
      for (const v of vehicles) if (v.latest) bounds.extend([v.latest.longitude, v.latest.latitude]);
      m.fitBounds(bounds, { padding: 60, maxZoom: 14, duration: 0 });
      fitted.current = true;
    }
    // Keep the followed vehicle in view; skipped while another animation (or a gesture) is running.
    const followed = selectedId ? vehicles.find(x => x.id === selectedId) : undefined;
    if (followingRef.current && followed?.latest && !m.isMoving()) {
      const b = m.getBounds();
      const position = followed.latest;
      if (shouldRecenter(position, { west: b.getWest(), south: b.getSouth(), east: b.getEast(), north: b.getNorth() })) {
        m.easeTo({ center: [position.longitude, position.latitude], duration: reducedMotion() ? 0 : FOLLOW_DURATION_MS });
      }
    }
  }, [vehicles, selectedId]);

  // Selecting a vehicle zooms in on it; clearing the selection returns to the whole fleet.
  const hadSelection = useRef(false);
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    // A new selection starts without camera follow (opt-in via the button).
    setFollowing(false);
    const v = vehicles.find(x => x.id === selectedId);
    if (v?.latest) {
      hadSelection.current = true;
      m.flyTo({ center: [v.latest.longitude, v.latest.latitude], zoom: Math.max(m.getZoom(), SELECTED_ZOOM), duration: reducedMotion() ? 0 : 700 });
    } else if (hadSelection.current && !selectedId) {
      hadSelection.current = false;
      const bounds = new maplibregl.LngLatBounds();
      for (const x of vehicles) if (x.latest) bounds.extend([x.latest.longitude, x.latest.latitude]);
      if (!bounds.isEmpty()) m.fitBounds(bounds, { padding: 60, maxZoom: 14, duration: reducedMotion() ? 0 : 700 });
    }
    // Only when the selection changes, not on every position update.
  }, [selectedId]);

  const followed = selectedId ? vehicles.find(x => x.id === selectedId) : undefined;
  function toggleFollow() {
    if (following) { setFollowing(false); return; }
    setFollowing(true);
    const m = map.current;
    if (m && followed?.latest) m.easeTo({ center: [followed.latest.longitude, followed.latest.latitude], duration: reducedMotion() ? 0 : FOLLOW_DURATION_MS });
  }

  return (
    <div className="map-wrap">
      <div ref={container} className="map" role="region" aria-label="Mapa de ubicación de vehículos" />
      {followed?.latest && !mapError && (
        <button type="button" className="map-follow" aria-pressed={following} onClick={toggleFollow}
          title={following ? 'Pausar el seguimiento del vehículo' : 'Volver a centrar y seguir el vehículo'}>
          {following ? <LocateFixed size={16} aria-hidden="true" /> : <LocateOff size={16} aria-hidden="true" />}
          {following ? `Siguiendo ${followed.plate}` : 'Seguir (en pausa)'}
        </button>
      )}
      {mapError && <p className="map-note" role="status">El mapa base no está disponible (sin conexión o servicio de teselas caído). Las posiciones siguen en la lista.</p>}
    </div>
  );
}
