import { STATUS_LABEL, type VehicleStatus } from '../fleetView';

/** Explains marker colors; each state is also written out, never color alone. */
export function MapLegend({ showAlerts }: { showAlerts: boolean }) {
  const items: VehicleStatus[] = showAlerts ? ['ok', 'stale', 'alert', 'accident', 'no-data'] : ['ok', 'stale', 'no-data'];
  return (
    <ul className="legend" aria-label="Leyenda del mapa">
      {items.map(s => <li key={s}><span className={`legend__dot legend__dot--${s}`} aria-hidden="true" />{STATUS_LABEL[s]}</li>)}
    </ul>
  );
}
