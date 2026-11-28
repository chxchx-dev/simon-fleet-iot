'use client';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatClock, formatLocal, formatUtc } from '../../../lib/time';
import type { ChartPoint } from '../fleetView';

type Metric = 'speedKmh' | 'fuelLiters';

const SPEC: Record<Metric, { title: string; unit: string; color: string; digits: number }> = {
  // One series per chart, one y-axis each; hues validated against the dark panel surface.
  speedKmh: { title: 'Velocidad', unit: 'km/h', color: '#3987e5', digits: 1 },
  fuelLiters: { title: 'Combustible', unit: 'L', color: '#d95926', digits: 2 },
};

export function HistoryChart({ points, metric }: { points: ChartPoint[]; metric: Metric }) {
  const spec = SPEC[metric];
  const id = `chart-${metric}`;
  const last = points.at(-1);
  return (
    <figure className="chart" aria-labelledby={`${id}-title`}>
      <figcaption id={`${id}-title`} className="chart__title">
        {spec.title} ({spec.unit})
        {last && <span className="muted"> · actual {last[metric].toFixed(spec.digits)} {spec.unit}</span>}
      </figcaption>
      {points.length < 2 ? <p className="muted small">Lecturas insuficientes en el intervalo para graficar.</p> : (
        <div aria-hidden="true">
          <ResponsiveContainer width="100%" height={200}>
            <LineChart data={points} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke="#26374b" />
              <XAxis dataKey="t" type="number" scale="time" domain={['dataMin', 'dataMax']} tickFormatter={formatClock} stroke="#a7b6c9" tick={{ fontSize: 12 }} minTickGap={32} />
              <YAxis stroke="#a7b6c9" tick={{ fontSize: 12 }} width={48} domain={[0, 'auto']} />
              <Tooltip
                contentStyle={{ background: '#0b1320', border: '1px solid #26374b', borderRadius: 8, color: '#e5edf5' }}
                labelFormatter={t => `${formatLocal(Number(t))} (${formatUtc(Number(t))})`}
                formatter={v => [`${Number(v).toFixed(spec.digits)} ${spec.unit}`, spec.title]}
              />
              <Line dataKey={metric} stroke={spec.color} strokeWidth={2} dot={false} activeDot={{ r: 4 }} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
      {points.length > 0 && (
        <details className="chart__table">
          <summary>Ver últimas lecturas en tabla</summary>
          <table>
            <thead><tr><th scope="col">Hora (UTC)</th><th scope="col">{spec.title} ({spec.unit})</th></tr></thead>
            <tbody>
              {points.slice(-10).reverse().map(p => (
                <tr key={p.t}><td>{formatUtc(p.t)}</td><td>{p[metric].toFixed(spec.digits)}</td></tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
    </figure>
  );
}
