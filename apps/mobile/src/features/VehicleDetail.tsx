import { StyleSheet, Text, View } from 'react-native';
import type { Alert, Session, Vehicle } from '@simon/contracts';
import { useHistory } from './useHistory';
import { LineChart } from './LineChart';
import { ageSeconds, formatAge, formatUtc, isStale } from '../lib/time';
import { STALE_AFTER_SECONDS } from '../lib/config';
import { colors } from '../theme';

export function VehicleDetail({ session, vehicle, alerts, nowMs, refreshToken }: {
  session: Session; vehicle: Vehicle; alerts: Alert[]; nowMs: number; refreshToken: number;
}) {
  const history = useHistory(session, vehicle.id, refreshToken);
  const l = vehicle.latest;
  const stale = isStale(l?.recordedAt, nowMs, STALE_AFTER_SECONDS);
  const alert = alerts.find((a) => a.vehicleId === vehicle.id && !a.resolvedAt);

  return (
    <View style={s.box}>
      <View style={s.head}>
        <Text style={s.plate}>{vehicle.plate}</Text>
        <Text style={[s.badge, { color: stale ? colors.stale : colors.accent }]}>
          {l ? (stale ? `Obsoleto · ${formatAge(ageSeconds(l.recordedAt, nowMs))}` : 'Actualizado') : 'Sin telemetría'}
        </Text>
      </View>
      <Text style={s.muted}>{vehicle.deviceId}</Text>
      {l ? (
        <Text style={s.text}>
          {l.speedKmh.toFixed(1)} km/h · {l.fuelLiters.toFixed(1)} L · {l.temperatureCelsius.toFixed(1)} °C
        </Text>
      ) : null}
      {l ? <Text style={s.muted}>Lectura: {formatUtc(l.recordedAt)}</Text> : null}
      {alert ? <Text style={s.warn}>Autonomía estimada: {alert.autonomyMinutes.toFixed(0)} min (&lt; 60)</Text> : null}
      <LineChart title="Velocidad" unit="km/h" color="#38bdf8" values={history.points.map((p) => p.speedKmh)} />
      <LineChart title="Combustible" unit="L" color={colors.accent} values={history.points.map((p) => p.fuelLiters)} />
      {history.fromCache && history.savedAt ? <Text style={s.muted}>Copia guardada el {formatUtc(history.savedAt)}</Text> : null}
    </View>
  );
}

const s = StyleSheet.create({
  box: { backgroundColor: colors.card, borderRadius: 14, padding: 16, gap: 8 },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  plate: { color: colors.text, fontSize: 20, fontWeight: 'bold' },
  badge: { fontWeight: '600' },
  text: { color: colors.text },
  muted: { color: colors.muted },
  warn: { color: colors.warn, fontWeight: '600' },
});
