import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Check, RefreshCw, TriangleAlert } from 'lucide-react-native';
import { radius, useTheme, type Palette } from '../theme';

/** Manual "sync now" for emergencies: shows progress and the real outcome. */
export function SyncButton({ syncing, onRefresh }: { syncing: boolean; onRefresh: () => Promise<boolean> }) {
  const { colors } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);
  const [outcome, setOutcome] = useState<'ok' | 'fail' | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const press = async () => {
    clearTimeout(timer.current);
    setOutcome(null);
    const ok = await onRefresh();
    setOutcome(ok ? 'ok' : 'fail');
    timer.current = setTimeout(() => setOutcome(null), 5000);
  };

  return (
    <View style={s.wrap}>
      <Pressable onPress={() => void press()} disabled={syncing} style={[s.btn, syncing && { opacity: 0.6 }]} accessibilityRole="button" accessibilityLabel="Sincronizar ahora" accessibilityState={{ busy: syncing, disabled: syncing }}>
        {syncing ? <ActivityIndicator size="small" color={colors.text} /> : <RefreshCw size={15} color={colors.text} />}
        <Text style={s.btnText}>{syncing ? 'Sincronizando…' : 'Sincronizar ahora'}</Text>
      </Pressable>
      {!syncing && outcome === 'ok' ? <View style={s.result}><Check size={14} color={colors.ok} /><Text style={{ color: colors.ok, fontSize: 12 }}>Datos al día</Text></View> : null}
      {!syncing && outcome === 'fail' ? <View style={s.result}><TriangleAlert size={14} color={colors.alert} /><Text style={{ color: colors.alert, fontSize: 12, flexShrink: 1 }}>Sin respuesta del servidor. Se muestran los últimos datos guardados.</Text></View> : null}
    </View>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  wrap: { gap: 6 },
  btn: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 9, paddingHorizontal: 14, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card },
  btnText: { color: colors.text, fontWeight: '600', fontSize: 13 },
  result: { flexDirection: 'row', alignItems: 'center', gap: 6 },
});
