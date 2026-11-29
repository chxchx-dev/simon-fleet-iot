import { useEffect, useMemo, useRef, useState } from 'react';
import { Modal, Pressable, useWindowDimensions, SafeAreaView, ScrollView, StatusBar, StyleSheet, Text, TextInput, View } from 'react-native';
import { ArrowLeft, Bell, Circle, CircleDot, LogOut, Moon, Spline, Sun } from 'lucide-react-native';
import type { Session } from '@simon/contracts';
import type { ScrollViewInstance } from 'react-native';
import { useAlertNotifications } from './useAlertNotifications';
import { useFleetSync, type Link } from './useFleetSync';
import { FleetMap, markerColor } from './FleetMap';
import { VehicleDetail } from './VehicleDetail';
import { useHistory } from './useHistory';
import { holdTrack, NO_TRACK } from '../lib/track';
import { SyncButton } from './SyncButton';
import { RoadsArt } from './RoadsArt';
import { BrandLogo } from './BrandLogo';
import { ageSeconds, formatAge, formatFriendly, isStale } from '../lib/time';
import { STALE_AFTER_SECONDS } from '../lib/config';
import { radius, useTheme, type Palette } from '../theme';

const NO_READINGS: never[] = [];

type Filter = 'all' | 'alert' | 'stale' | 'ok';
const FILTER_LABEL: Record<Filter, string> = { all: 'Todos', alert: 'Alertas', stale: 'Obsoletos', ok: 'Reportando' };
const LEGEND: { label: string; color: 'ok' | 'stale' | 'alert'; admin?: boolean }[] = [
  { label: 'Activo', color: 'ok' },
  { label: 'Obsoleto', color: 'stale' },
  { label: 'Alerta', color: 'alert', admin: true },
];
const RANK = { alert: 0, stale: 1, ok: 2 } as const;

const LINK_TEXT: Record<Link, string> = { live: 'En vivo', reconnecting: 'Reconectando…', offline: 'Sin conexión · datos guardados' };
const LINK_COLOR: Record<Link, 'ok' | 'stale' | 'alert'> = { live: 'ok', reconnecting: 'stale', offline: 'alert' };
const ROLE_LABEL = { Admin: 'Administrador', SuperAdmin: 'Super administrador', Operator: 'Operador' } as const;

export function Dashboard({ session, onLogout, onUnauthorized }: { session: Session; onLogout: () => void; onUnauthorized: () => void }) {
  const { colors, mode, toggle } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);
  const { height: winH } = useWindowDimensions();
  const fleet = useFleetSync(session, onUnauthorized);
  const [menu, setMenu] = useState<'none' | 'alerts' | 'user'>('none');
  const [tab, setTab] = useState<'map' | 'list'>('map');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [nowMs, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);

  const vehicles = fleet.snapshot?.vehicles ?? [];
  const alerts = fleet.snapshot?.alerts ?? [];
  const selected = vehicles.find((v) => v.id === selectedId) ?? null;
  // One request feeds both the charts and the map path. The path is a history snapshot: built once
  // per vehicle (from network data when it arrives) and not redrawn on every sync; the pin carries
  // the live position. Readings of a previous vehicle are never used.
  const history = useHistory(session, selected?.id ?? null, fleet.syncedAt ?? 0);
  const selectedKey = selected?.id ?? null;
  const ownHistory = selectedKey !== null && history.vehicleId === selectedKey;
  const [heldTrack, setHeldTrack] = useState(NO_TRACK);
  const nextTrack = holdTrack(heldTrack, selectedKey, ownHistory ? history.points : NO_READINGS, ownHistory && !history.fromCache);
  if (nextTrack !== heldTrack) setHeldTrack(nextTrack); // adjust state during render (React pattern), no effect round-trip
  const track = nextTrack.track;
  const trackSavedAt = !nextTrack.complete && ownHistory && history.fromCache ? history.savedAt : null;

  const stale = vehicles.filter((v) => v.latest && isStale(v.latest.recordedAt, nowMs, STALE_AFTER_SECONDS)).length;
  const reporting = vehicles.filter((v) => v.latest).length - stale;
  const isAdmin = session.role === 'Admin' || session.role === 'SuperAdmin';
  const activeAlerts = useMemo(() => alerts.filter((a) => !a.resolvedAt).sort((a, b) => a.autonomyMinutes - b.autonomyMinutes), [alerts]);
  const notif = useAlertNotifications(activeAlerts, fleet.snapshot !== null);
  const plateOf = (id: string) => vehicles.find((v) => v.id === id)?.plate ?? 'Vehículo';
  const linkColor = colors[LINK_COLOR[fleet.link]];
  const openAlerts = () => { notif.markSeen(); setMenu('alerts'); };
  const goTo = (id: string) => { setMenu('none'); setTab('map'); select(id, 'map'); };
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const scroller = useRef<ScrollViewInstance>(null);
  const detailY = useRef(0);
  const mapY = useRef(0);

  // Most urgent first; matching is on plate only (never on the real device id).
  const rows = useMemo(() => {
    const status = (v: (typeof vehicles)[number]): keyof typeof RANK =>
      alerts.some((a) => a.vehicleId === v.id && !a.resolvedAt) ? 'alert' : isStale(v.latest?.recordedAt, nowMs, STALE_AFTER_SECONDS) ? 'stale' : 'ok';
    const q = query.trim().toLowerCase();
    return vehicles
      .map((v) => ({ v, st: status(v) }))
      .filter(({ v, st }) => (filter === 'all' || filter === st) && (q === '' || v.plate.toLowerCase().includes(q)))
      .sort((a, b) => RANK[a.st] - RANK[b.st] || a.v.plate.localeCompare(b.v.plate));
  }, [vehicles, alerts, nowMs, filter, query]);
  const statusLabel = { alert: 'Alerta', stale: 'Obsoleto', ok: 'Reportando' } as const;

  // On the map tab the map stays on screen (top of the scroll) with the detail below it;
  // scrolling to the detail would leave only a sliver of the map and hide the vehicle.
  const select = (id: string | null, onTab: typeof tab = tab) => {
    setSelectedId(id);
    if (id) setTimeout(() => scroller.current?.scrollTo({ y: Math.max((onTab === 'map' ? mapY.current : detailY.current) - 8, 0), animated: true }), 150);
    else scroller.current?.scrollTo({ y: 0, animated: true });
  };

  return (
    <SafeAreaView style={s.root}>
      <StatusBar barStyle="light-content" />
      {/* Brand band: same identity as the login (navy + roads), holds the header and the KPIs */}
      <View style={s.band}>
        <View style={s.bandArt}><RoadsArt color={colors.onHero} animated={false} /></View>
        <View style={s.header}>
          <View style={s.brand}>
            <BrandLogo size={38} bg={colors.onHero} fg={colors.hero} />
            <View style={{ flexShrink: 1 }}>
              <Text style={s.title}>Simon Fleet</Text>
              <View style={s.linkPill}>
                <View style={[s.linkDot, { backgroundColor: linkColor }]} />
                <Text style={s.link}>{LINK_TEXT[fleet.link]}</Text>
              </View>
            </View>
          </View>
          <View style={s.actions}>
            <Pressable onPress={toggle} hitSlop={6} style={s.iconBtn} accessibilityRole="button" accessibilityLabel={mode === 'dark' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}>
              {mode === 'dark' ? <Sun size={18} color={colors.onHero} /> : <Moon size={18} color={colors.onHero} />}
            </Pressable>
            {isAdmin ? (
              <Pressable onPress={openAlerts} hitSlop={6} style={s.iconBtn} accessibilityRole="button" accessibilityLabel={notif.unread > 0 ? `Alertas, ${notif.unread} sin leer` : 'Alertas'}>
                <Bell size={18} color={colors.onHero} />
                {activeAlerts.length > 0 ? (
                  <View style={[s.badge, { backgroundColor: notif.unread > 0 ? colors.alert : colors.none }]}><Text style={s.badgeText}>{activeAlerts.length}</Text></View>
                ) : null}
              </Pressable>
            ) : null}
            <Pressable onPress={() => setMenu('user')} hitSlop={6} style={s.avatar} accessibilityRole="button" accessibilityLabel="Menú de usuario">
              <Text style={s.avatarText}>{ROLE_LABEL[session.role].charAt(0)}</Text>
            </Pressable>
          </View>
        </View>
      </View>

      {/* Sheet: rounded top like the login, holds everything else */}
      <View style={s.body}>
      {notif.toastIds.length > 0 ? (
        <Pressable style={s.toast} onPress={() => { notif.dismissToast(); openAlerts(); }} accessibilityRole="alert">
          <Text style={s.toastText}><Text style={{ fontWeight: '800' }}>Nueva alerta de combustible: </Text>{notif.toastIds.map((id) => plateOf(activeAlerts.find((a) => a.id === id)?.vehicleId ?? '')).join(', ')}. Toca para verla.</Text>
        </Pressable>
      ) : null}
      <View style={s.syncRow}>
        <Text style={s.sync}>
          {fleet.fromCache ? 'Mostrando datos guardados. ' : ''}
          {fleet.syncedAt ? `Última sincronización ${formatAge(ageSeconds(new Date(fleet.syncedAt).toISOString(), nowMs))} · ${formatFriendly(fleet.syncedAt, nowMs)}` : 'Sin sincronizar'}
        </Text>
        <SyncButton syncing={fleet.syncing} onRefresh={fleet.refresh} />
      </View>

      <Modal visible={menu !== 'none'} transparent animationType="fade" onRequestClose={() => setMenu('none')}>
        <Pressable style={s.overlay} onPress={() => setMenu('none')}>
          <Pressable style={s.sheet} onPress={() => {}}>
            {menu === 'alerts' ? (
              <>
                <Text style={s.sheetTitle}>Alertas</Text>
                <Text style={s.muted}>Autonomía estimada menor a 60 min según el consumo reciente.</Text>
                {activeAlerts.length === 0 ? <Text style={s.hint}>Sin alertas activas.</Text> : activeAlerts.map((a) => (
                  <Pressable key={a.id} style={s.alertRow} onPress={() => goTo(a.vehicleId)}>
                    <Text style={s.rowTitle}>{plateOf(a.vehicleId)}</Text>
                    <Text style={s.alertText}>Autonomía ≈ {a.autonomyMinutes.toFixed(0)} min</Text>
                    <Text style={s.muted}>Desde {formatFriendly(a.createdAt, nowMs)}</Text>
                  </Pressable>
                ))}
              </>
            ) : (
              <>
                <View style={s.userHead}>
                  <View style={s.avatar}><Text style={s.avatarText}>{ROLE_LABEL[session.role].charAt(0)}</Text></View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.sheetTitle}>{ROLE_LABEL[session.role]}</Text>
                    <Text style={s.muted}>Cuenta {session.userId.slice(0, 8)}…</Text>
                  </View>
                </View>
                <Text style={s.muted}>Conexión: {LINK_TEXT[fleet.link]}</Text>
                <Text style={s.muted}>{fleet.syncedAt ? `Última sincronización ${formatFriendly(fleet.syncedAt, nowMs)}` : 'Sin sincronizar'}</Text>
                <Pressable style={s.menuBtn} onPress={toggle}>{mode === 'dark' ? <Sun size={16} color={colors.text} /> : <Moon size={16} color={colors.text} />}<Text style={s.logout}>{mode === 'dark' ? 'Tema claro' : 'Tema oscuro'}</Text></Pressable>
                <Pressable style={[s.menuBtn, s.menuBtnDanger]} onPress={() => { setMenu('none'); onLogout(); }}><LogOut size={16} color={colors.alert} /><Text style={[s.logout, { color: colors.alert }]}>Cerrar sesión</Text></Pressable>
              </>
            )}
          </Pressable>
        </Pressable>
      </Modal>

      <ScrollView ref={scroller} contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
        <View style={s.tiles}>
          <Tile s={s} label="Flota" value={vehicles.length} accent={colors.blue} />
          <Tile s={s} label="Reportando" value={Math.max(reporting, 0)} accent={colors.ok} />
          <Tile s={s} label="Obsoletos" value={stale} accent={colors.yellow} />
          {isAdmin ? <Tile s={s} label="Alertas" value={alerts.length} accent={colors.alert} /> : null}
        </View>

        <View style={s.toolbar}>
          <View style={s.tabs}>
            {(['map', 'list'] as const).map((t) => (
              <Pressable key={t} onPress={() => setTab(t)} style={[s.tab, tab === t && s.tabOn]}>
                <Text style={[s.tabText, tab === t && { color: colors.onAccent }]}>{t === 'map' ? 'Mapa' : 'Flota'}</Text>
              </Pressable>
            ))}
          </View>
          {tab === 'map' ? <View style={s.legend}>
            {LEGEND.filter((l) => !l.admin || isAdmin).map((l) => (
              <View key={l.label} style={s.legendItem}><View style={[s.dot, { backgroundColor: colors[l.color] }]} /><Text style={s.muted}>{l.label}</Text></View>
            ))}
            {track.start ? (
              <>
                <View style={s.legendItem}><Spline size={13} color={colors.accent} /><Text style={s.muted}>Recorrido</Text></View>
                <View style={s.legendItem}><Circle size={13} color={colors.accent} /><Text style={s.muted}>Inicio</Text></View>
                <View style={s.legendItem}><CircleDot size={13} color={colors.accent} /><Text style={s.muted}>Actual</Text></View>
              </>
            ) : null}
          </View> : null}
        </View>
        {tab === 'map' ? (
          <View onLayout={(e) => { mapY.current = e.nativeEvent.layout.y; }} style={[s.mapBox, { height: Math.max(260, Math.round(winH * 0.4)) }]}>
            <FleetMap vehicles={vehicles} alerts={alerts} selectedId={selectedId} nowMs={nowMs} onSelect={select} track={track} trackOutdated={trackSavedAt !== null} />
            {trackSavedAt !== null && track.start ? (
              <View style={s.mapNote} accessibilityRole="text">
                <Text style={s.mapNoteText}>Recorrido de la copia guardada ({formatFriendly(trackSavedAt, nowMs)}): puede no estar actualizado.</Text>
              </View>
            ) : null}
            {selected ? (
              <Pressable onPress={() => select(null)} style={s.mapBack} accessibilityRole="button" accessibilityLabel="Ver toda la flota">
                <ArrowLeft size={14} color={colors.text} /><Text style={s.logout}>Toda la flota</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
        {tab === 'list' ? (
          <View style={{ gap: 8 }}>
            <TextInput style={s.search} value={query} onChangeText={setQuery} placeholder="Buscar placa…" placeholderTextColor={colors.muted} autoCapitalize="characters" />
            <View style={s.chips}>
              {(Object.keys(FILTER_LABEL) as Filter[]).filter((f) => f !== 'alert' || isAdmin).map((f) => (
                <Pressable key={f} onPress={() => setFilter(f)} style={[s.chip, filter === f && s.chipOn]}>
                  <Text style={[s.chipText, filter === f && { color: colors.onAccent }]}>{FILTER_LABEL[f]}</Text>
                </Pressable>
              ))}
            </View>
            {rows.length === 0 ? <Text style={s.hint}>Ningún vehículo coincide con el filtro.</Text> : null}
          </View>
        ) : null}
        {tab === 'list' ? (
          <View style={{ gap: 12 }}>
            {rows.map(({ v, st }) => (
              <Pressable key={v.id} style={[s.row, v.id === selectedId && s.rowOn]} onPress={() => select(v.id)}>
                <View style={[s.dot, { backgroundColor: markerColor(v, alerts, nowMs, colors) }]} />
                <View style={{ flex: 1 }}>
                  <Text style={s.rowTitle}>{v.plate}</Text>
                  <Text style={s.muted}>{statusLabel[st]}{v.latest ? ` · hace ${Math.max(0, Math.round((nowMs - Date.parse(v.latest.recordedAt)) / 1000))} s` : ' · sin lecturas'}</Text>
                </View>
                <Text style={s.rowValue}>{v.latest ? `${v.latest.fuelLiters.toFixed(1)} L` : '—'}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        {selected ? (
          <View onLayout={(e) => { detailY.current = e.nativeEvent.layout.y; }} style={{ gap: 8 }}>
            <Pressable onPress={() => select(null)} hitSlop={8} style={s.closeBtn}><ArrowLeft size={14} color={colors.text} /><Text style={s.logout}>Volver a todos los vehículos</Text></Pressable>
            <VehicleDetail vehicle={selected} alerts={alerts} nowMs={nowMs} history={history} />
          </View>
        ) : (
          <Text style={s.hint}>{vehicles.length ? 'Selecciona un vehículo en el mapa o en la flota.' : 'Sin datos todavía.'}</Text>
        )}
      </ScrollView>
      </View>
    </SafeAreaView>
  );
}

function Tile({ label, value, accent, s }: { label: string; value: number; accent: string; s: ReturnType<typeof makeStyles> }) {
  return (
    <View style={s.tile}>
      <Text style={s.tileValue}>{value}</Text>
      <View style={s.tileLabelRow}><View style={[s.tileDot, { backgroundColor: accent }]} /><Text style={s.tileLabel} numberOfLines={1}>{label}</Text></View>
    </View>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.hero },
  band: { backgroundColor: colors.hero, paddingTop: (StatusBar.currentHeight ?? 24) + 6, paddingBottom: 34, overflow: 'hidden' },
  bandArt: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, opacity: 0.55 },
  body: { flex: 1, marginTop: -22, backgroundColor: colors.bg, borderTopLeftRadius: 26, borderTopRightRadius: 26, overflow: 'hidden', paddingTop: 6 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 8 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10, flexShrink: 1 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  iconBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', top: -4, right: -4, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: '#fff', fontSize: 11, fontWeight: '800' },
  avatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.onHero, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: colors.hero, fontWeight: '800', fontSize: 16 },
  toast: { marginHorizontal: 12, marginTop: 10, backgroundColor: colors.alertSoft, borderColor: colors.alert, borderWidth: 1, borderLeftWidth: 4, borderRadius: 12, padding: 12 },
  toastText: { color: colors.text, fontSize: 13.5, lineHeight: 19 },
  overlay: { flex: 1, backgroundColor: colors.overlay, justifyContent: 'flex-start', alignItems: 'flex-end', paddingTop: 96, paddingHorizontal: 12 },
  sheet: { width: '100%', maxWidth: 380, maxHeight: '75%', backgroundColor: colors.card, borderRadius: radius.card, borderWidth: 1, borderColor: colors.border, padding: 16, gap: 8 },
  sheetTitle: { color: colors.text, fontSize: 17, fontWeight: '800' },
  userHead: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 4 },
  alertRow: { backgroundColor: colors.alertSoft, borderColor: colors.alert, borderWidth: 1, borderRadius: 12, padding: 12, gap: 2 },
  alertText: { color: colors.text },
  menuBtn: { backgroundColor: colors.cardAlt, borderRadius: 12, borderWidth: 1, borderColor: colors.border, paddingVertical: 11, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8 },
  menuBtnDanger: { borderColor: colors.alert },
  title: { color: colors.onHero, fontSize: 18, fontWeight: '800' },
  linkPill: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 3, alignSelf: 'flex-start', backgroundColor: 'rgba(255,255,255,0.12)', borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 2 },
  linkDot: { width: 8, height: 8, borderRadius: 4 },
  link: { color: colors.onHero, fontWeight: '600', fontSize: 11.5 },
  logout: { color: colors.text, fontWeight: '600', fontSize: 13 },
  syncRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 6, gap: 10 },
  sync: { flex: 1, color: colors.muted, fontSize: 11.5, lineHeight: 15 },
  content: { padding: 12, paddingTop: 4, gap: 10, paddingBottom: 32, width: '100%', maxWidth: 760, alignSelf: 'center' },
  tiles: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, marginTop: 8, width: '100%', maxWidth: 760, alignSelf: 'center' },
  // Solid cards (not translucent): readable over the roads in both themes.
  tile: { flex: 1, backgroundColor: colors.card, borderRadius: 14, paddingVertical: 10, paddingHorizontal: 10, borderWidth: 1, borderColor: colors.border, shadowColor: '#0f1b2e', shadowOpacity: 0.15, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 3 },
  tileLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 2 },
  tileDot: { width: 7, height: 7, borderRadius: 4 },
  tileLabel: { color: colors.muted, fontWeight: '700', fontSize: 11, flexShrink: 1 },
  tileValue: { color: colors.text, fontSize: 24, fontWeight: '800' },
  tabs: { flexDirection: 'row', gap: 4, backgroundColor: colors.card, borderRadius: radius.pill, padding: 3 },
  tab: { paddingVertical: 6, paddingHorizontal: 16, borderRadius: radius.pill },
  tabOn: { backgroundColor: colors.accent },
  tabText: { color: colors.text, fontWeight: '700' },
  mapBack: { position: 'absolute', top: 10, left: 10, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.card, borderRadius: radius.pill, paddingVertical: 7, paddingHorizontal: 12, borderWidth: 1, borderColor: colors.border },
  mapNote: { position: 'absolute', left: 10, right: 10, bottom: 10, backgroundColor: colors.card, borderRadius: 10, borderWidth: 1, borderLeftWidth: 4, borderColor: colors.stale, paddingVertical: 6, paddingHorizontal: 10 },
  mapNoteText: { color: colors.text, fontSize: 12 },
  mapBox: { height: 300, borderRadius: radius.card, overflow: 'hidden', borderWidth: 1, borderColor: colors.border },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.card, borderRadius: 18, padding: 14, borderWidth: 1, borderColor: 'transparent' },
  rowOn: { borderColor: colors.accent },
  dot: { width: 10, height: 10, borderRadius: 5 },
  rowTitle: { color: colors.text, fontWeight: '700' },
  rowValue: { color: colors.text, fontWeight: '600' },
  hint: { color: colors.muted, textAlign: 'center', paddingVertical: 8 },
  muted: { color: colors.muted, fontSize: 12 },
  toolbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, flexShrink: 1, justifyContent: 'flex-end' },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  search: { backgroundColor: colors.card, color: colors.text, borderRadius: 12, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 14, paddingVertical: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingVertical: 6, paddingHorizontal: 14, borderRadius: radius.pill, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  chipOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  chipText: { color: colors.text, fontWeight: '600', fontSize: 13 },
  closeBtn: { alignSelf: 'flex-end', flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.card, borderRadius: radius.pill, paddingVertical: 6, paddingHorizontal: 14, borderWidth: 1, borderColor: colors.border },
});
