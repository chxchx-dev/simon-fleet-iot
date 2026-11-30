'use client';
import { useMemo } from 'react';
import { ArrowLeft, CheckCircle2, Clock, Cpu, Fuel, Gauge, MapPin, Siren, Thermometer, Timer, type LucideIcon } from 'lucide-react';
import { HISTORY_MAX_POINTS } from '../../../lib/config';
import { formatAge, formatFriendly, formatLocal, formatUtc } from '../../../lib/time';
import { toChartPoints, type VehicleView } from '../fleetView';
import type { VehicleHistory } from '../useVehicleHistory';
import { HistoryChart } from './HistoryChart';
import { StatusBadge } from './StatusBadge';

export const HISTORY_RANGES = [
  { minutes: 15, label: '15 min' },
  { minutes: 60, label: '1 h' },
  { minutes: 360, label: '6 h' },
] as const;

interface Props {
  vehicle: VehicleView;
  history: VehicleHistory;
  rangeMinutes: number;
  onRangeChange(minutes: number): void;
  staleAfterSeconds: number;
  onClose(): void;
}

export function VehicleDetail({ vehicle: v, history, rangeMinutes, onRangeChange, staleAfterSeconds, onClose }: Props) {
  const points = useMemo(() => toChartPoints(history.readings), [history.readings]);
  const l = v.latest;
  const exact = l ? `${formatUtc(l.recordedAt)} · ${formatLocal(l.recordedAt)}` : undefined;
  return (
    <section className="panel detail" aria-labelledby="detail-title">
      <header className="detail__head">
        <div>
          <p className="detail__eyebrow">Ficha del vehículo</p>
          <h2 id="detail-title">{v.plate}</h2>
        </div>
        <div className="detail__actions">
          <StatusBadge status={v.status} />
          <button type="button" className="ghost" onClick={onClose}><ArrowLeft size={16} aria-hidden="true" />Volver a todos</button>
        </div>
      </header>

      {v.incident && (
        <p className="callout callout--accident" role="status">
          <Siren size={18} aria-hidden="true" />
          <span><strong>Accidente reportado</strong> <time dateTime={v.incident.createdAt} title={formatUtc(v.incident.createdAt)}>{formatFriendly(v.incident.createdAt)}</time>. Requiere atención hasta que se resuelva.</span>
        </p>
      )}
      {l ? (
        <>
          {v.alert ? (
            <p className="callout callout--alert" role="status">
              <Fuel size={18} aria-hidden="true" />
              <span><strong>Combustible bajo.</strong> Autonomía estimada de {v.alert.autonomyMinutes.toFixed(0)} min; conviene reabastecer pronto.</span>
            </p>
          ) : v.stale ? (
            <p className="callout callout--stale" role="status">
              <Clock size={18} aria-hidden="true" />
              <span><strong>Sin reportar hace {formatAge(v.ageSeconds).replace('hace ', '')}.</strong> Los valores mostrados pueden no reflejar el estado actual (límite: {staleAfterSeconds} s).</span>
            </p>
          ) : v.incident ? null : (
            <p className="callout callout--ok">
              <CheckCircle2 size={18} aria-hidden="true" />
              <span><strong>Operando con normalidad.</strong> Reportó {formatAge(v.ageSeconds)}.</span>
            </p>
          )}

          <dl className="readings">
            <Reading icon={Gauge} label="Velocidad" value={l.speedKmh.toFixed(1)} unit="km/h" tone="blue" />
            <Reading icon={Fuel} label="Combustible" value={l.fuelLiters.toFixed(1)} unit="litros" tone="green" />
            <Reading icon={Thermometer} label="Temperatura" value={l.temperatureCelsius.toFixed(1)} unit="°C" tone="orange" />
            {v.alert && <Reading icon={Timer} label="Autonomía estimada" value={v.alert.autonomyMinutes.toFixed(0)} unit="minutos" tone="alert" />}
          </dl>

          <dl className="facts">
            <div><dt><MapPin size={14} aria-hidden="true" />Ubicación</dt><dd>{l.latitude.toFixed(5)}, {l.longitude.toFixed(5)}</dd></div>
            <div><dt><Clock size={14} aria-hidden="true" />Última lectura</dt><dd><time dateTime={l.recordedAt} title={exact}>{formatFriendly(l.recordedAt)}</time> · {formatAge(v.ageSeconds)}</dd></div>
            <div><dt><Cpu size={14} aria-hidden="true" />Equipo de rastreo</dt><dd><code>{v.deviceId}</code></dd></div>
          </dl>
        </>
      ) : (
        <>
          <p className="callout callout--stale"><Clock size={18} aria-hidden="true" /><span><strong>Sin telemetría.</strong> Este vehículo aún no ha enviado datos.</span></p>
          <dl className="facts"><div><dt><Cpu size={14} aria-hidden="true" />Equipo de rastreo</dt><dd><code>{v.deviceId}</code></dd></div></dl>
        </>
      )}

      <div className="detail__history">
        <div className="range" role="group" aria-label="Intervalo del histórico">
          <span className="muted small">Historial:</span>
          {HISTORY_RANGES.map(r => (
            <button key={r.minutes} type="button" aria-pressed={r.minutes === rangeMinutes} onClick={() => onRangeChange(r.minutes)}>{r.label}</button>
          ))}
        </div>
        <p className="muted small" aria-live="polite">
          {history.loading ? 'Actualizando histórico…' : `${points.length} lecturas${points.length >= HISTORY_MAX_POINTS ? ` (máximo ${HISTORY_MAX_POINTS}, las más recientes)` : ''}`}
          {history.source === 'cache' && !history.loading && history.cachedAt !== null ? ` · copia guardada: ${formatFriendly(history.cachedAt)}` : ''}
        </p>
        {history.error && <p className="warn small" role="status">{history.error}</p>}
        <HistoryChart points={points} metric="speedKmh" />
        <HistoryChart points={points} metric="fuelLiters" />
      </div>
    </section>
  );
}

function Reading({ icon: Icon, label, value, unit, tone }: { icon: LucideIcon; label: string; value: string; unit: string; tone: string }) {
  return (
    <div className={`reading reading--${tone}`}>
      <dt><Icon size={14} aria-hidden="true" />{label}</dt>
      <dd className="reading__value">{value}<span>{unit}</span></dd>
    </div>
  );
}
