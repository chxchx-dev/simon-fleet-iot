import { formatUtc } from '../../../lib/time';
import { alertedVehicles, type VehicleView } from '../fleetView';

interface Props {
  vehicles: VehicleView[];
  onSelect(id: string): void;
}

/** Rendered only for admin sessions; the API returns no alerts to operators. */
export function AlertsPanel({ vehicles, onSelect }: Props) {
  const withAlert = alertedVehicles(vehicles);
  return (
    <section className="panel" aria-labelledby="alerts-title">
      <h2 id="alerts-title">Alertas predictivas de combustible</h2>
      <p className="muted small">Autonomía estimada menor a 60 min según el consumo reciente.</p>
      <div aria-live="polite" aria-relevant="additions removals">
        {withAlert.length === 0 ? <p>Sin alertas activas.</p> : (
          <ul className="alerts">
            {withAlert.map(v => (
              <li key={v.alert.id} className="alert">
                <button type="button" className="link" onClick={() => onSelect(v.id)}>{v.plate}</button>
                <span>Autonomía ≈ <strong>{v.alert.autonomyMinutes.toFixed(0)} min</strong></span>
                <small>Desde <time dateTime={v.alert.createdAt}>{formatUtc(v.alert.createdAt)}</time></small>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
