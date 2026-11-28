import { useEffect, useState } from 'react';
import { Pressable, SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { Session } from '@simon/contracts';
import { useFleetSync, type Link } from './useFleetSync';
import { FleetMap, markerColor } from './FleetMap';
import { VehicleDetail } from './VehicleDetail';
import { formatUtc } from '../lib/time';
import { colors } from '../theme';

const LINK_TEXT: Record<Link, string> = { live: 'En vivo', reconnecting: 'Reconectando…', offline: 'Sin conexión · datos guardados' };
const LINK_COLOR: Record<Link, string> = { live: colors.accent, reconnecting: colors.warn, offline: colors.danger };

export function Dashboard({ session, onLogout, onUnauthorized }: { session: Session; onLogout: () => void; onUnauthorized: () => void }) {
  const fleet = useFleetSync(session, onUnauthorized);
  const [tab, setTab] = useState<'map' | 'list'>('map');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [nowMs, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);

  const vehicles = fleet.snapshot?.vehicles ?? [];
  const alerts = fleet.snapshot?.alerts ?? [];
  const selected = vehicles.find((v) => v.id === selectedId) ?? null;

  return (
    <SafeAreaView style={s.root}>
      <View style={s.header}>
        <View>
          <Text style={s.brand}>SIMON / FLEET · {session.role}</Text>
          <Text style={[s.link, { color: LINK_COLOR[fleet.link] }]}>{LINK_TEXT[fleet.link]}</Text>
        </View>
        <Pressable onPress={onLogout} hitSlop={8}><Text style={s.logout}>Cerrar sesión</Text></Pressable>
      </View>
      <Text style={s.sync}>
        {fleet.fromCache ? 'Mostrando datos guardados. ' : ''}
        {fleet.syncedAt ? `Última sincronización ${formatUtc(fleet.syncedAt)}` : 'Sin sincronizar'}
      </Text>

      {session.role === 'Admin' && alerts.length > 0 ? (
        <Text style={s.alertBar}>Alertas activas: {alerts.length}</Text>
      ) : null}

      <View style={s.tabs}>
        {(['map', 'list'] as const).map((t) => (
          <Pressable key={t} onPress={() => setTab(t)} style={[s.tab, tab === t && s.tabOn]}>
            <Text style={[s.tabText, tab === t && { color: colors.bg }]}>{t === 'map' ? 'Mapa' : 'Flota'}</Text>
          </Pressable>
        ))}
      </View>

      {tab === 'map' ? (
        <View style={s.mapBox}>
          <FleetMap vehicles={vehicles} alerts={alerts} selectedId={selectedId} nowMs={nowMs} onSelect={setSelectedId} />
        </View>
      ) : null}

      <ScrollView contentContainerStyle={s.content}>
        {tab === 'list' ? vehicles.map((v) => (
          <Pressable key={v.id} style={s.row} onPress={() => setSelectedId(v.id)}>
            <View style={[s.dot, { backgroundColor: markerColor(v, alerts, nowMs) }]} />
            <View style={{ flex: 1 }}>
              <Text style={s.rowTitle}>{v.plate}</Text>
              <Text style={s.muted}>{v.deviceId}</Text>
            </View>
            <Text style={s.muted}>{v.latest ? `${v.latest.fuelLiters.toFixed(1)} L` : '—'}</Text>
          </Pressable>
        )) : null}
        {selected ? (
          <VehicleDetail session={session} vehicle={selected} alerts={alerts} nowMs={nowMs} refreshToken={fleet.syncedAt ?? 0} />
        ) : (
          <Text style={s.muted}>{vehicles.length ? 'Selecciona un vehículo.' : 'Sin datos todavía.'}</Text>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, paddingTop: 36 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16 },
  brand: { color: colors.accent, fontWeight: 'bold' },
  link: { fontWeight: '600', marginTop: 2 },
  logout: { color: colors.muted },
  sync: { color: colors.muted, paddingHorizontal: 16, paddingVertical: 6, fontSize: 12 },
  alertBar: { backgroundColor: '#3b2a14', color: colors.warn, marginHorizontal: 16, padding: 8, borderRadius: 8, fontWeight: '600' },
  tabs: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingVertical: 8 },
  tab: { paddingVertical: 6, paddingHorizontal: 16, borderRadius: 20, backgroundColor: colors.card },
  tabOn: { backgroundColor: colors.accent },
  tabText: { color: colors.text, fontWeight: '600' },
  mapBox: { height: 280, marginHorizontal: 16, borderRadius: 14, overflow: 'hidden' },
  content: { padding: 16, gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.card, borderRadius: 12, padding: 12 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  rowTitle: { color: colors.text, fontWeight: '600' },
  muted: { color: colors.muted },
});
