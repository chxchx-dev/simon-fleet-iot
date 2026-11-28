import { memo, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, Text, View } from 'react-native';
import MapView, { Marker, Polyline, type Region } from 'react-native-maps';
import { LocateFixed, LocateOff } from 'lucide-react-native';
import type { Alert, Vehicle } from '@simon/contracts';
import { isStale } from '../lib/time';
import { STALE_AFTER_SECONDS } from '../lib/config';
import { palettes, useTheme } from '../theme';
import type { VehicleTrack } from '../lib/track';
import { regionBounds, shouldRecenter } from '../lib/follow';

const FOLLOW_DURATION_MS = 600;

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

/**
 * History path of the selected vehicle. Memoized: the dashboard holds the same `track` object
 * between syncs, so the map's per-second re-renders do not rebuild the polylines.
 */
const TrackOverlay = memo(function TrackOverlay({ track, outdated, accent, card }: { track: VehicleTrack; outdated: boolean; accent: string; card: string }) {
  return (
    <>
      {track.segments.map((seg, i) => (
        <Polyline key={`seg-${i}`} coordinates={seg.map((p) => ({ latitude: p.latitude, longitude: p.longitude }))}
          strokeColor={accent} strokeWidth={4} lineCap="round" lineJoin="round" zIndex={1}
          lineDashPattern={outdated ? [10, 8] : undefined} />
      ))}
      {/* Start: hollow ring. End: solid dot at the last reading of the history (the live pin may have moved on). */}
      {track.start ? (
        <Marker coordinate={{ latitude: track.start.latitude, longitude: track.start.longitude }} anchor={{ x: 0.5, y: 0.5 }}
          tracksViewChanges={false} title="Inicio del recorrido" zIndex={2}>
          <View style={[styles.end, { backgroundColor: card, borderColor: accent }]} />
        </Marker>
      ) : null}
      {track.end ? (
        <Marker coordinate={{ latitude: track.end.latitude, longitude: track.end.longitude }} anchor={{ x: 0.5, y: 0.5 }}
          tracksViewChanges={false} title="Última posición del recorrido" zIndex={2}>
          <View style={[styles.end, { backgroundColor: accent, borderColor: card }]} />
        </Marker>
      ) : null}
    </>
  );
});

/** Native map. `alerts` is empty for operators (the API never sends them). */
export function FleetMap({ vehicles, alerts, selectedId, nowMs, onSelect, track, trackOutdated }: {
  vehicles: Vehicle[]; alerts: Alert[]; selectedId: string | null; nowMs: number; onSelect: (id: string) => void;
  /** Path of the selected vehicle (coordinates only); empty when nothing is selected. */
  track: VehicleTrack;
  /** The path comes from the saved copy: drawn dashed so it never passes for the live one. */
  trackOutdated: boolean;
}) {
  const { colors, mode } = useTheme();
  const ref = useRef<MapView>(null);
  const fitted = useRef(false);
  const located = vehicles.filter((v) => v.latest);
  // Camera follow is opt-in (button): by default the map never moves on its own. Once on, it
  // keeps the vehicle in view until the user moves the map by hand.
  const [following, setFollowing] = useState(false);
  const region = useRef<Region | null>(null);
  const reduceMotion = useRef(false);

  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then((on) => { reduceMotion.current = on; }).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', (on) => { reduceMotion.current = on; });
    return () => sub.remove();
  }, []);

  const centerOn = (latitude: number, longitude: number) => {
    if (reduceMotion.current) ref.current?.setCamera({ center: { latitude, longitude } });
    else ref.current?.animateCamera({ center: { latitude, longitude } }, { duration: FOLLOW_DURATION_MS });
  };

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
    // A new selection starts without camera follow (opt-in via the button).
    setFollowing(false);
    const v = located.find((x) => x.id === selectedId);
    if (v) {
      hadSelection.current = true;
      ref.current?.animateToRegion({ latitude: v.latest!.latitude, longitude: v.latest!.longitude, latitudeDelta: 0.006, longitudeDelta: 0.006 }, reduceMotion.current ? 0 : 600);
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

  // Keep the followed vehicle in view when a new position arrives (only near the edge, not on every reading).
  const followed = located.find((x) => x.id === selectedId);
  const followedLat = followed?.latest?.latitude;
  const followedLng = followed?.latest?.longitude;
  useEffect(() => {
    if (!following || followedLat === undefined || followedLng === undefined || !region.current) return;
    if (shouldRecenter({ latitude: followedLat, longitude: followedLng }, regionBounds(region.current))) centerOn(followedLat, followedLng);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [followedLat, followedLng, following]);

  const toggleFollow = () => {
    if (following) { setFollowing(false); return; }
    setFollowing(true);
    if (followedLat !== undefined && followedLng !== undefined) centerOn(followedLat, followedLng);
  };

  return (
    <View style={StyleSheet.absoluteFill}>
    <MapView ref={ref} style={StyleSheet.absoluteFill} userInterfaceStyle={mode} customMapStyle={mode === 'dark' ? DARK_MAP : []}
      initialRegion={{ latitude: 4.711, longitude: -74.0721, latitudeDelta: 0.3, longitudeDelta: 0.3 }}
      // `isGesture` (Google Maps, the Android target) separates the user's pan/zoom from our own animations.
      onRegionChange={(_r, details) => { if (details?.isGesture) setFollowing(false); }}
      onPanDrag={() => setFollowing(false)}
      onRegionChangeComplete={(r) => { region.current = r; }}>
      <TrackOverlay track={track} outdated={trackOutdated} accent={colors.accent} card={colors.card} />
      {located.map((v) => (
        <Marker key={v.id} identifier={v.id} title={v.plate}
          coordinate={{ latitude: v.latest!.latitude, longitude: v.latest!.longitude }}
          pinColor={v.id === selectedId ? colors.accent : markerColor(v, alerts, nowMs, colors)}
          onPress={() => onSelect(v.id)} />
      ))}
    </MapView>
    {followed ? (
      <Pressable onPress={toggleFollow} accessibilityRole="button" accessibilityState={{ selected: following }}
        accessibilityLabel={following ? `Siguiendo ${followed.plate}. Pulsa para pausar` : 'Seguimiento en pausa. Pulsa para seguir el vehículo'}
        style={[styles.follow, { backgroundColor: following ? colors.accentSoft : colors.card, borderColor: following ? colors.accent : colors.border }]}>
        {following ? <LocateFixed size={14} color={colors.text} /> : <LocateOff size={14} color={colors.text} />}
        <Text style={[styles.followText, { color: colors.text }]}>{following ? `Siguiendo ${followed.plate}` : 'Seguir (en pausa)'}</Text>
      </Pressable>
    ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  end: { width: 14, height: 14, borderRadius: 7, borderWidth: 3 },
  follow: { position: 'absolute', top: 10, right: 10, flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 999, paddingVertical: 7, paddingHorizontal: 12, borderWidth: 1 },
  followText: { fontWeight: '600', fontSize: 13 },
});
