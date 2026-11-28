'use client';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatClock, formatFriendly } from '../../../lib/time';
import type { ChartPoint } from '../fleetView';

type Metric = 'speedKmh' | 'fuelLiters';

const SPEC: Record<Metric, { title: string; unit: string; color: string; digits: number }> = {
  // One series per chart, one y-axis each; hues validated against the dark panel surface.
  speedKmh: { title: 'Velocidad', unit: 'km/h', color: 'var(--t-blue)', digits: 1 },
  fuelLiters: { title: 'Combustible', unit: 'L', color: 'var(--t-orange)', digits: 2 },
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
              <CartesianGrid vertical={false} stroke="var(--border)" />
              <XAxis dataKey="t" type="number" scale="time" domain={['dataMin', 'dataMax']} tickFormatter={formatClock} stroke="var(--muted)" tick={{ fontSize: 12 }} minTickGap={32} />
              <YAxis stroke="var(--muted)" tick={{ fontSize: 12 }} width={48} domain={[0, 'auto']} />
              <Tooltip
                contentStyle={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8, color: 'var(--text)' }}
                labelFormatter={t => formatFriendly(Number(t))}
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
            <thead><tr><th scope="col">Hora</th><th scope="col">{spec.title} ({spec.unit})</th></tr></thead>
            <tbody>
              {points.slice(-10).reverse().map(p => (
                <tr key={p.t}><td>{new Date(p.t).toLocaleTimeString('es-CO')}</td><td>{p[metric].toFixed(spec.digits)}</td></tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
    </figure>
  );
}
