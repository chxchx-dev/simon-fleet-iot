import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { Alert, Incident, Vehicle } from '@simon/contracts';
import type { HistoryState } from './useHistory';
import { LineChart } from './LineChart';
import { CheckCircle2, Clock, Siren, Cpu, Fuel, Gauge, MapPin, Thermometer, Timer, type LucideIcon } from 'lucide-react-native';
import { ageSeconds, formatAge, formatFriendly, isStale } from '../lib/time';
import { STALE_AFTER_SECONDS } from '../lib/config';
import { radius, useTheme, type Palette } from '../theme';

export function VehicleDetail({ vehicle, alerts, incidents = [], nowMs, history }: {
  vehicle: Vehicle; alerts: Alert[]; incidents?: Incident[]; nowMs: number; history: HistoryState;
}) {
  const { colors } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);
  const l = vehicle.latest;
  const stale = isStale(l?.recordedAt, nowMs, STALE_AFTER_SECONDS);
  const alert = alerts.find((a) => a.vehicleId === vehicle.id && !a.resolvedAt);

  const incident = incidents.find((i) => i.vehicleId === vehicle.id && !i.resolvedAt);
  const ageText = l ? formatAge(ageSeconds(l.recordedAt, nowMs)) : '';
  const callout = incident
    ? { color: colors.alert, Icon: Siren, title: 'Accidente reportado.', body: ` Operación detenida desde ${formatFriendly(incident.createdAt, nowMs)} hasta que un administrador lo resuelva.` }
    : !l
    ? { color: colors.stale, Icon: Clock, title: 'Sin telemetría.', body: ' Este vehículo aún no ha enviado datos.' }
    : alert
      ? { color: colors.alert, Icon: Fuel, title: 'Combustible bajo.', body: ` Autonomía estimada de ${alert.autonomyMinutes.toFixed(0)} min; conviene reabastecer pronto.` }
      : stale
        ? { color: colors.stale, Icon: Clock, title: `Sin reportar ${ageText}.`, body: ` Los valores pueden no reflejar el estado actual (límite: ${STALE_AFTER_SECONDS} s).` }
        : { color: colors.ok, Icon: CheckCircle2, title: 'Operando con normalidad.', body: ` Reportó ${ageText}.` };

  return (
    <View style={s.box}>
      <View>
        <Text style={s.eyebrow}>Ficha del vehículo</Text>
        <Text style={s.plate}>{vehicle.plate}</Text>
      </View>
      <View style={[s.callout, { borderLeftColor: callout.color }]}>
        <callout.Icon size={18} color={callout.color} />
        <Text style={s.calloutText}><Text style={{ fontWeight: '800' }}>{callout.title}</Text>{callout.body}</Text>
      </View>
      {l ? (
        <View style={s.grid}>
          <Reading s={s} icon={Gauge} label="Velocidad" value={l.speedKmh.toFixed(1)} unit="km/h" accent={colors.blue} />
          <Reading s={s} icon={Fuel} label="Combustible" value={l.fuelLiters.toFixed(1)} unit="litros" accent={colors.green} />
          <Reading s={s} icon={Thermometer} label="Temperatura" value={l.temperatureCelsius.toFixed(1)} unit="°C" accent={colors.orange} />
          {alert ? <Reading s={s} icon={Timer} label="Autonomía" value={alert.autonomyMinutes.toFixed(0)} unit="minutos" accent={colors.alert} /> : null}
        </View>
      ) : null}
      <View style={s.facts}>
        {l ? <Fact s={s} icon={MapPin} label="Ubicación" value={`${l.latitude.toFixed(5)}, ${l.longitude.toFixed(5)}`} /> : null}
        {l ? <Fact s={s} icon={Clock} label="Última lectura" value={`${formatFriendly(l.recordedAt, nowMs)} · ${ageText}`} /> : null}
        <Fact s={s} icon={Cpu} label="Equipo de rastreo" value={vehicle.deviceId} />
      </View>
      <LineChart title="Velocidad" unit="km/h" color={colors.blue} values={history.points.map((p) => p.speedKmh)} />
      <LineChart title="Combustible" unit="L" color={colors.green} values={history.points.map((p) => p.fuelLiters)} />
      {history.fromCache && history.savedAt ? <Text style={s.muted}>Copia guardada: {formatFriendly(history.savedAt, nowMs)}</Text> : null}
    </View>
  );
}

function Fact({ icon: Icon, label, value, s }: { icon: LucideIcon; label: string; value: string; s: ReturnType<typeof makeStyles> }) {
  return (
    <View style={s.fact}>
      <View style={s.factLabelRow}><Icon size={13} color={s.factLabel.color as string} /><Text style={s.factLabel}>{label}</Text></View>
      <Text style={s.factValue}>{value}</Text>
    </View>
  );
}

function Reading({ icon: Icon, label, value, unit, accent, s }: { icon: LucideIcon; label: string; value: string; unit: string; accent: string; s: ReturnType<typeof makeStyles> }) {
  return (
    <View style={[s.reading, { borderLeftColor: accent }]}>
      <View style={s.factLabelRow}><Icon size={13} color={s.readingLabel.color as string} /><Text style={s.readingLabel}>{label}</Text></View>
      <Text style={s.readingValue}>{value}<Text style={s.readingUnit}> {unit}</Text></Text>
    </View>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 12, columnGap: 10, marginVertical: 8 },
  reading: { flexGrow: 1, flexBasis: '45%', borderLeftWidth: 3, paddingLeft: 10, paddingVertical: 4 },
  readingLabel: { color: colors.muted, fontWeight: '700', fontSize: 10.5, textTransform: 'uppercase', letterSpacing: 0.8 },
  readingValue: { color: colors.text, fontWeight: '800', fontSize: 24, marginTop: 2 },
  readingUnit: { color: colors.muted, fontWeight: '600', fontSize: 12 },
  eyebrow: { color: colors.muted, fontWeight: '700', fontSize: 10.5, textTransform: 'uppercase', letterSpacing: 0.8 },
  callout: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', borderLeftWidth: 3, borderRadius: 10, padding: 10, backgroundColor: colors.cardAlt },
  calloutText: { color: colors.text, flex: 1, fontSize: 13.5 },
  facts: { gap: 8, paddingVertical: 4, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.border },
  fact: { paddingVertical: 4 },
  factLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  factLabel: { color: colors.muted, fontWeight: '700', fontSize: 12 },
  factValue: { color: colors.text, fontSize: 14, marginTop: 2 },
  box: { backgroundColor: colors.card, borderRadius: radius.card, padding: 16, gap: 8, borderWidth: 1, borderColor: colors.border },
  plate: { color: colors.text, fontSize: 24, fontWeight: '800' },
  badge: { fontWeight: '600' },
  text: { color: colors.text },
  muted: { color: colors.muted },
  warn: { color: colors.orange, fontWeight: '600' },
});
