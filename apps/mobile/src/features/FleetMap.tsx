import { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, Text, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { LocateFixed, LocateOff } from 'lucide-react-native';
import type { Alert, Incident, Vehicle } from '@simon/contracts';
import { isStale } from '../lib/time';
import { STALE_AFTER_SECONDS } from '../lib/config';
import { palettes, useTheme } from '../theme';
import { shouldRecenter, type ViewBounds } from '../lib/follow';
import { mapHtml } from './mapHtml';

const FOLLOW_DURATION_MS = 600;

export function markerColor(v: Vehicle, alerts: Alert[], nowMs: number, colors: typeof palettes.light, incidents: Incident[] = []): string {
  if (incidents.some((i) => i.vehicleId === v.id && !i.resolvedAt)) return colors.alert; // an open accident outranks stale/ok
  if (isStale(v.latest?.recordedAt, nowMs, STALE_AFTER_SECONDS)) return colors.stale;
  return alerts.some((a) => a.vehicleId === v.id && !a.resolvedAt) ? colors.alert : colors.ok;
}

/** Map (Leaflet + OpenStreetMap inside a WebView). `alerts` is empty for operators (the API never sends them). */
export function FleetMap({ vehicles, alerts, incidents = [], selectedId, nowMs, onSelect }: {
  vehicles: Vehicle[]; alerts: Alert[]; incidents?: Incident[]; selectedId: string | null; nowMs: number; onSelect: (id: string) => void;
  /** Path of the selected vehicle (coordinates only); empty when nothing is selected. */
  /** The path comes from the saved copy: drawn dashed so it never passes for the live one. */
}) {
  const { colors, mode } = useTheme();
  const web = useRef<WebView<object>>(null);
  const ready = useRef(false);
  const located = vehicles.filter((v) => v.latest);
  const html = useMemo(() => mapHtml(mode === 'dark'), [mode]);
  // Camera follow is opt-in (button): by default the map never moves on its own. Once on, it
  // keeps the vehicle in view until the user moves the map by hand.
  const [following, setFollowing] = useState(false);
  const view = useRef<ViewBounds | null>(null);
  const reduceMotion = useRef(false);

  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then((on) => { reduceMotion.current = on; }).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', (on) => { reduceMotion.current = on; });
    return () => sub.remove();
  }, []);

  const send = (m: object) => web.current?.injectJavaScript(`handle({data:${JSON.stringify(JSON.stringify(m))}});true;`);

  // Full picture (markers) goes to the page on every change; the page diffs markers itself.
  useEffect(() => {
    if (!ready.current) return;
    send({
      type: 'state', accent: colors.accent, card: colors.card,
      markers: located.map((v) => ({
        id: v.id, title: v.plate, lat: v.latest!.latitude, lng: v.latest!.longitude,
        color: v.id === selectedId ? colors.accent : markerColor(v, alerts, nowMs, colors, incidents), selected: v.id === selectedId,
      })),
    });
  });

  // Selecting zooms in on the vehicle; clearing the selection shows the whole fleet again.
  const hadSelection = useRef(false);
  useEffect(() => {
    // A new selection starts without camera follow (opt-in via the button).
    setFollowing(false);
    const v = located.find((x) => x.id === selectedId);
    const animate = !reduceMotion.current;
    if (v) {
      hadSelection.current = true;
      send({ type: 'zoomTo', lat: v.latest!.latitude, lng: v.latest!.longitude, animate });
    } else if (hadSelection.current && !selectedId && located.length > 0) {
      hadSelection.current = false;
      send({ type: 'fit', points: located.map((x) => [x.latest!.latitude, x.latest!.longitude]), animate });
    }
    // Only when the selection changes, not on every position update.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  const followed = located.find((x) => x.id === selectedId);
  const followedLat = followed?.latest?.latitude;
  const followedLng = followed?.latest?.longitude;
  const centerOn = (lat: number, lng: number) => send({ type: 'center', lat, lng, animate: !reduceMotion.current });
  // Keep the followed vehicle in view when a new position arrives (only near the edge, not on every reading).
  useEffect(() => {
    if (!following || followedLat === undefined || followedLng === undefined || !view.current) return;
    if (shouldRecenter({ latitude: followedLat, longitude: followedLng }, view.current)) centerOn(followedLat, followedLng);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [followedLat, followedLng, following]);

  const toggleFollow = () => {
    if (following) { setFollowing(false); return; }
    setFollowing(true);
    if (followedLat !== undefined && followedLng !== undefined) centerOn(followedLat, followedLng);
  };

  const onMessage = (e: WebViewMessageEvent) => {
    let m: { type: string; id?: string; bounds?: ViewBounds };
    try { m = JSON.parse(e.nativeEvent.data); } catch { return; }
    if (m.type === 'ready') ready.current = true;
    else if (m.type === 'select' && m.id) onSelect(m.id);
    else if (m.type === 'gesture') setFollowing(false);
    else if (m.type === 'region' && m.bounds) view.current = m.bounds;
  };

  return (
    <View style={StyleSheet.absoluteFill}>
    <WebView<object> ref={web} style={StyleSheet.absoluteFill} originWhitelist={['*']} source={{ html, baseUrl: 'https://localhost' }}
      javaScriptEnabled domStorageEnabled onMessage={onMessage} overScrollMode="never"
      onLoadEnd={() => { ready.current = true; }} />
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
