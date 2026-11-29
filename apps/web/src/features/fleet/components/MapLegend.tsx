import { Circle, CircleDot, Spline } from 'lucide-react';
import { STATUS_LABEL, type VehicleStatus } from '../fleetView';

/** Explains marker colors; each state is also written out, never color alone. */
export function MapLegend({ showAlerts, showTrack = false }: { showAlerts: boolean; showTrack?: boolean }) {
  const items: VehicleStatus[] = showAlerts ? ['ok', 'stale', 'alert', 'accident', 'no-data'] : ['ok', 'stale', 'no-data'];
  return (
    <ul className="legend" aria-label="Leyenda del mapa">
      {items.map(s => <li key={s}><span className={`legend__dot legend__dot--${s}`} aria-hidden="true" />{STATUS_LABEL[s]}</li>)}
      {showTrack && (
        <>
          <li className="legend__track"><Spline size={14} aria-hidden="true" />Recorrido reciente (se corta donde faltan datos)</li>
          <li className="legend__track"><Circle size={14} aria-hidden="true" />Inicio</li>
          <li className="legend__track"><CircleDot size={14} aria-hidden="true" />Última posición</li>
        </>
      )}
    </ul>
  );
}
