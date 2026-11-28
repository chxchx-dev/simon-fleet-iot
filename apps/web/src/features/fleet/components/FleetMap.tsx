'use client';
import { useEffect, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import { MAP_STYLE_URLS } from '../../../lib/config';
import { useTheme } from '../../../lib/theme';
import { STATUS_LABEL, type VehicleView } from '../fleetView';

const SELECTED_ZOOM = 15;
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const DEFAULT_CENTER: [number, number] = [-74.8, 10.98];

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

  useEffect(() => {
    if (!container.current) return;
    const m = new maplibregl.Map({ container: container.current, style: MAP_STYLE_URLS[themeRef.current], center: DEFAULT_CENTER, zoom: 11, attributionControl: { compact: true } });
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    // Style/tiles unreachable before the first render (e.g. offline): explain instead of a blank box.
    m.on('error', () => { if (!m.isStyleLoaded()) setMapError(true); });
    m.on('load', () => setMapError(false));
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
    map.current?.setStyle(MAP_STYLE_URLS[theme]);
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
  }, [vehicles, selectedId]);

  // Selecting a vehicle zooms in on it; clearing the selection returns to the whole fleet.
  const hadSelection = useRef(false);
  useEffect(() => {
    const m = map.current;
    if (!m) return;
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

  return (
    <div className="map-wrap">
      <div ref={container} className="map" role="region" aria-label="Mapa de ubicación de vehículos" />
      {mapError && <p className="map-note" role="status">El mapa base no está disponible (sin conexión o servicio de teselas caído). Las posiciones siguen en la lista.</p>}
    </div>
  );
}
