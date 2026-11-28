import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Polyline } from 'react-native-svg';
import { useTheme, type Palette } from '../theme';

const W = 300;
const H = 90;

/** Minimal line chart. `values` are plotted in order; the unit is always shown. */
export function LineChart({ title, unit, values, color }: { title: string; unit: string; values: number[]; color: string }) {
  const { colors } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);
  const finite = values.filter(Number.isFinite);
  const min = Math.min(...finite);
  const max = Math.max(...finite);
  const span = max - min || 1;
  const points = finite
    .map((v, i) => `${finite.length === 1 ? W / 2 : (i / (finite.length - 1)) * W},${H - 6 - ((v - min) / span) * (H - 12)}`)
    .join(' ');

  return (
    <View style={s.box}>
      <View style={s.head}>
        <Text style={s.title}>{title}</Text>
        <Text style={s.range}>{finite.length ? `${min.toFixed(1)} – ${max.toFixed(1)} ${unit}` : 'sin datos'}</Text>
      </View>
      {finite.length ? (
        <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
          <Polyline points={points} fill="none" stroke={color} strokeWidth={2} />
        </Svg>
      ) : null}
    </View>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  box: { gap: 6 },
  head: { flexDirection: 'row', justifyContent: 'space-between' },
  title: { color: colors.text, fontWeight: '600' },
  range: { color: colors.muted },
});
