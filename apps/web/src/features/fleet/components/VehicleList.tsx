import { formatAge, formatFriendly, formatUtc } from '../../../lib/time';
import type { VehicleView } from '../fleetView';
import { StatusBadge } from './StatusBadge';

interface Props {
  vehicles: VehicleView[];
  selectedId: string | null;
  onSelect(id: string): void;
}

export function VehicleList({ vehicles, selectedId, onSelect }: Props) {
  if (vehicles.length === 0) return <p className="muted">Sin vehículos para mostrar.</p>;
  return (
    <ul className="vehicles" aria-label="Vehículos">
      {vehicles.map(v => (
        <li key={v.id}>
          <button type="button" className="vehicle" aria-pressed={v.id === selectedId} onClick={() => onSelect(v.id)}>
            <span className="vehicle__head">
              <strong className="vehicle__plate">{v.plate}</strong>
              <StatusBadge status={v.status} />
            </span>
            <span className="vehicle__device">Dispositivo <code>{v.deviceId}</code></span>
            {v.latest ? (
              <span className="vehicle__metrics">
                <span>{v.latest.speedKmh.toFixed(1)} km/h</span>
                <span>{v.latest.fuelLiters.toFixed(1)} L</span>
                <span>{v.latest.temperatureCelsius.toFixed(1)} °C</span>
              </span>
            ) : null}
            <span className={v.stale ? 'vehicle__age vehicle__age--stale' : 'vehicle__age'}>
              {v.latest ? <>Última lectura {formatAge(v.ageSeconds)} · <time dateTime={v.latest.recordedAt} title={formatUtc(v.latest.recordedAt)}>{formatFriendly(v.latest.recordedAt)}</time></> : 'Sin lecturas registradas'}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
