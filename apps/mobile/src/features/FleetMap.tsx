import { useEffect, useRef } from 'react';
import { StyleSheet } from 'react-native';
import MapView, { Marker } from 'react-native-maps';
import type { Alert, Vehicle } from '@simon/contracts';
import { isStale } from '../lib/time';
import { STALE_AFTER_SECONDS } from '../lib/config';
import { colors } from '../theme';

export function markerColor(v: Vehicle, alerts: Alert[], nowMs: number): string {
  if (isStale(v.latest?.recordedAt, nowMs, STALE_AFTER_SECONDS)) return colors.stale;
  return alerts.some((a) => a.vehicleId === v.id && !a.resolvedAt) ? colors.warn : colors.accent;
}

/** Native map. `alerts` is empty for operators (the API never sends them). */
export function FleetMap({ vehicles, alerts, selectedId, nowMs, onSelect }: {
  vehicles: Vehicle[]; alerts: Alert[]; selectedId: string | null; nowMs: number; onSelect: (id: string) => void;
}) {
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

  return (
    <MapView ref={ref} style={StyleSheet.absoluteFill} userInterfaceStyle="dark"
      initialRegion={{ latitude: 4.711, longitude: -74.0721, latitudeDelta: 0.3, longitudeDelta: 0.3 }}>
      {located.map((v) => (
        <Marker key={v.id} identifier={v.id} title={v.plate}
          coordinate={{ latitude: v.latest!.latitude, longitude: v.latest!.longitude }}
          pinColor={v.id === selectedId ? '#38bdf8' : markerColor(v, alerts, nowMs)}
          onPress={() => onSelect(v.id)} />
      ))}
    </MapView>
  );
}
