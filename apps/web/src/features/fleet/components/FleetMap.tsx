'use client';
import { useEffect, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import { LocateFixed, LocateOff } from 'lucide-react';
import { MAP_STYLE_URLS } from '../../../lib/config';
import { useTheme } from '../../../lib/theme';
import { formatFriendly } from '../../../lib/time';
import { STATUS_LABEL, shouldRecenter, type VehicleTrack, type VehicleView } from '../fleetView';

const SELECTED_ZOOM = 15;
const FOLLOW_DURATION_MS = 600;
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const DEFAULT_CENTER: [number, number] = [-74.085, 4.65];

interface Props {
  vehicles: VehicleView[];
  selectedId: string | null;
  onSelect(id: string): void;
  /** Recent path of the selected vehicle; empty when nothing is selected. */
  track: VehicleTrack;
  /** Epoch ms of the saved copy the track comes from; null when it is fresh from the network. */
  trackCachedAt: number | null;
}

const TRACK_SOURCE = 'selected-track';
const TRACK_LINE = 'selected-track-line';
const TRACK_ENDS = 'selected-track-ends';

type TrackData = Extract<Parameters<maplibregl.GeoJSONSource['setData']>[0], { type: 'FeatureCollection' }>;

/** Coordinates only: no vehicle id, device id or alert state goes into the map source. */
function trackData(track: VehicleTrack): TrackData {
  const features: TrackData['features'] = [];
  if (track.segments.length > 0) {
    features.push({ type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates: track.segments.map(seg => seg.map(p => [p.longitude, p.latitude])) } });
  }
  if (track.start) features.push({ type: 'Feature', properties: { kind: 'start' }, geometry: { type: 'Point', coordinates: [track.start.longitude, track.start.latitude] } });
  if (track.end) features.push({ type: 'Feature', properties: { kind: 'end' }, geometry: { type: 'Point', coordinates: [track.end.longitude, track.end.latitude] } });
  return { type: 'FeatureCollection', features };
}

const cssVar = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/** Adds (once per style) and updates the track layers; a theme change replaces the style, so it runs again. */
function drawTrack(m: maplibregl.Map, track: VehicleTrack, outdated: boolean): void {
  const accent = cssVar('--accent') || '#2f5fb3';
  const surface = cssVar('--surface') || '#ffffff';
  const source = m.getSource(TRACK_SOURCE) as maplibregl.GeoJSONSource | undefined;
  if (source) source.setData(trackData(track));
  else m.addSource(TRACK_SOURCE, { type: 'geojson', data: trackData(track) });
  if (!m.getLayer(TRACK_LINE)) {
    m.addLayer({ id: TRACK_LINE, type: 'line', source: TRACK_SOURCE, // `geometry-type` reports multi-geometries as their single type, so a MultiLineString matches 'LineString'.
    filter: ['==', ['geometry-type'], 'LineString'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-width': 4 } });
  }
  if (!m.getLayer(TRACK_ENDS)) {
    m.addLayer({ id: TRACK_ENDS, type: 'circle', source: TRACK_SOURCE, filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-stroke-width': 3 } });
  }
  m.setPaintProperty(TRACK_LINE, 'line-color', accent);
  m.setPaintProperty(TRACK_LINE, 'line-opacity', outdated ? 0.55 : 0.9);
  // A saved copy is drawn dashed so it never passes for the live path.
  m.setPaintProperty(TRACK_LINE, 'line-dasharray', outdated ? [1.5, 1.5] : undefined);
  // Start: hollow ring. Current position: solid dot (the vehicle marker sits on top of it).
  m.setPaintProperty(TRACK_ENDS, 'circle-radius', ['match', ['get', 'kind'], 'start', 6, 5]);
  m.setPaintProperty(TRACK_ENDS, 'circle-color', ['match', ['get', 'kind'], 'start', surface, accent]);
  m.setPaintProperty(TRACK_ENDS, 'circle-stroke-color', ['match', ['get', 'kind'], 'start', accent, surface]);
}

function describe(v: VehicleView): string {
  return `${v.plate}: ${STATUS_LABEL[v.status]}`;
}

export default function FleetMap({ vehicles, selectedId, onSelect, track, trackCachedAt }: Props) {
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
  const trackRef = useRef({ track, outdated: trackCachedAt !== null });
  trackRef.current = { track, outdated: trackCachedAt !== null };
  // `isStyleLoaded()` is also false while tiles load; only the style itself matters for adding layers.
  const styleReady = useRef(false);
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
    // Fires on the first style and on every theme swap (custom layers do not survive setStyle).
    m.on('style.load', () => { styleReady.current = true; drawTrack(m, trackRef.current.track, trackRef.current.outdated); });
    map.current = m;
    const current = markers.current;
    return () => {
      current.forEach(x => x.marker.remove());
      current.clear();
      m.remove();
      map.current = null;
      fitted.current = false;
      styleReady.current = false;
    };
  }, []);

  // Swap the base style on theme change; DOM markers are unaffected.
  const appliedTheme = useRef(theme);
  useEffect(() => {
    if (appliedTheme.current === theme) return;
    appliedTheme.current = theme;
    // No diff: a full reload emits `style.load`, where the track is drawn again with the new accent.
    styleReady.current = false;
    map.current?.setStyle(MAP_STYLE_URLS[theme], { diff: false });
  }, [theme]);

  // The track is a history snapshot held by the dashboard (same reference between syncs), so this
  // only runs on selection/range change, the first network load and deselection; not per reading.
  const outdated = trackCachedAt !== null;
  useEffect(() => {
    if (map.current && styleReady.current) drawTrack(map.current, track, outdated);
  }, [track, outdated]);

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
      {trackCachedAt !== null && (track.start || track.end) && (
        <p className="map-note map-note--track" role="status">Recorrido de la copia guardada ({formatFriendly(trackCachedAt)}): puede no estar actualizado.</p>
      )}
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
