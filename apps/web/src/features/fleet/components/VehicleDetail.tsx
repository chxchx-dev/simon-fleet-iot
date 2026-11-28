'use client';
import { useMemo } from 'react';
import { HISTORY_MAX_POINTS } from '../../../lib/config';
import { formatAge, formatLocal, formatUtc } from '../../../lib/time';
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
}

export function VehicleDetail({ vehicle: v, history, rangeMinutes, onRangeChange, staleAfterSeconds }: Props) {
  const points = useMemo(() => toChartPoints(history.readings), [history.readings]);
  return (
    <section className="panel detail" aria-labelledby="detail-title">
      <header className="detail__head">
        <div>
          <h2 id="detail-title">{v.plate}</h2>
          <p className="muted small">Dispositivo <code>{v.deviceId}</code></p>
        </div>
        <StatusBadge status={v.status} />
      </header>

      {v.latest ? (
        <>
          <dl className="readings">
            <div><dt>Velocidad</dt><dd>{v.latest.speedKmh.toFixed(1)} km/h</dd></div>
            <div><dt>Combustible</dt><dd>{v.latest.fuelLiters.toFixed(2)} L</dd></div>
            <div><dt>Temperatura</dt><dd>{v.latest.temperatureCelsius.toFixed(1)} °C</dd></div>
            <div><dt>Posición</dt><dd>{v.latest.latitude.toFixed(5)}, {v.latest.longitude.toFixed(5)}</dd></div>
            {v.alert && <div className="readings__alert"><dt>Autonomía estimada</dt><dd>{v.alert.autonomyMinutes.toFixed(0)} min</dd></div>}
          </dl>
          <p className={v.stale ? 'stale-note' : 'muted small'}>
            {v.stale && <strong>Dato obsoleto (más de {staleAfterSeconds} s sin reportar). </strong>}
            Última lectura {formatAge(v.ageSeconds)}: <time dateTime={v.latest.recordedAt}>{formatUtc(v.latest.recordedAt)}</time> · hora local {formatLocal(v.latest.recordedAt)}
          </p>
        </>
      ) : <p className="muted">Este vehículo aún no ha enviado telemetría.</p>}

      <div className="detail__history">
        <div className="range" role="group" aria-label="Intervalo del histórico">
          <span className="muted small">Histórico:</span>
          {HISTORY_RANGES.map(r => (
            <button key={r.minutes} type="button" aria-pressed={r.minutes === rangeMinutes} onClick={() => onRangeChange(r.minutes)}>{r.label}</button>
          ))}
        </div>
        <p className="muted small" aria-live="polite">
          {history.loading ? 'Actualizando histórico…' : `${points.length} lecturas${points.length >= HISTORY_MAX_POINTS ? ` (máximo ${HISTORY_MAX_POINTS}, las más recientes)` : ''}`}
          {history.source === 'cache' && !history.loading && history.cachedAt !== null ? ` · copia guardada el ${formatUtc(history.cachedAt)}` : ''}
        </p>
        {history.error && <p className="warn small" role="status">{history.error}</p>}
        <HistoryChart points={points} metric="speedKmh" />
        <HistoryChart points={points} metric="fuelLiters" />
      </div>
    </section>
  );
}
