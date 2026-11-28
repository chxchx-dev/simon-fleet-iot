import { useEffect, useRef } from 'react';
import { StyleSheet } from 'react-native';
import MapView, { Marker } from 'react-native-maps';
import type { Alert, Vehicle } from '@simon/contracts';
import { isStale } from '../lib/time';
import { STALE_AFTER_SECONDS } from '../lib/config';
import { palettes, useTheme } from '../theme';

export function markerColor(v: Vehicle, alerts: Alert[], nowMs: number, colors: typeof palettes.light): string {
  if (isStale(v.latest?.recordedAt, nowMs, STALE_AFTER_SECONDS)) return colors.stale;
  return alerts.some((a) => a.vehicleId === v.id && !a.resolvedAt) ? colors.alert : colors.ok;
}

// Dark style for the Google map (Android); light uses the default style.
const DARK_MAP = [
  { elementType: 'geometry', stylers: [{ color: '#1a212c' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#9aa6b8' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#12171f' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#2c3644' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#0f1b2e' }] },
  { featureType: 'poi', stylers: [{ visibility: 'off' }] },
];

/** Native map. `alerts` is empty for operators (the API never sends them). */
export function FleetMap({ vehicles, alerts, selectedId, nowMs, onSelect }: {
  vehicles: Vehicle[]; alerts: Alert[]; selectedId: string | null; nowMs: number; onSelect: (id: string) => void;
}) {
  const { colors, mode } = useTheme();
  const ref = useRef<MapView>(null);
  const fitted = useRef(false);
  const located = vehicles.filter((v) => v.latest);

  useEffect(() => {
    if (fitted.current || located.length === 0) return;
    fitted.current = true;
    ref.current?.fitToCoordinates(
      located.map((v) => ({ latitude: v.latest!.latitude, longitude: v.latest!.longitude })),
      { edgePadding: { top: 60, right: 60, bottom: 60, left: 60 }, animated: false },
    );
  }, [located.length]);

  // Selecting zooms in on the vehicle; clearing the selection shows the whole fleet again.
  const hadSelection = useRef(false);
  useEffect(() => {
    const v = located.find((x) => x.id === selectedId);
    if (v) {
      hadSelection.current = true;
      ref.current?.animateToRegion({ latitude: v.latest!.latitude, longitude: v.latest!.longitude, latitudeDelta: 0.006, longitudeDelta: 0.006 }, 600);
    } else if (hadSelection.current && !selectedId && located.length > 0) {
      hadSelection.current = false;
      ref.current?.fitToCoordinates(
        located.map((x) => ({ latitude: x.latest!.latitude, longitude: x.latest!.longitude })),
        { edgePadding: { top: 60, right: 60, bottom: 60, left: 60 }, animated: true },
      );
    }
    // Only when the selection changes, not on every position update.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  return (
    <MapView ref={ref} style={StyleSheet.absoluteFill} userInterfaceStyle={mode} customMapStyle={mode === 'dark' ? DARK_MAP : []}
      initialRegion={{ latitude: 4.711, longitude: -74.0721, latitudeDelta: 0.3, longitudeDelta: 0.3 }}>
      {located.map((v) => (
        <Marker key={v.id} identifier={v.id} title={v.plate}
          coordinate={{ latitude: v.latest!.latitude, longitude: v.latest!.longitude }}
          pinColor={v.id === selectedId ? colors.accent : markerColor(v, alerts, nowMs, colors)}
          onPress={() => onSelect(v.id)} />
      ))}
    </MapView>
  );
}
