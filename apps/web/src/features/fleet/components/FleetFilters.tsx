import { STATUS_LABEL, type StatusFilter, type VehicleView } from '../fleetView';

interface Props {
  vehicles: VehicleView[];
  filter: StatusFilter;
  query: string;
  showAlerts: boolean;
  onFilter(f: StatusFilter): void;
  onQuery(q: string): void;
}

const SHORT: Record<StatusFilter, string> = { all: 'Todos', accident: 'Accidentes', alert: 'Alertas', stale: 'Obsoletos', ok: 'Reportando', 'no-data': 'Sin datos' };

/** Quick narrowing for long fleets: by status and by plate. */
export function FleetFilters({ vehicles, filter, query, showAlerts, onFilter, onQuery }: Props) {
  const options: StatusFilter[] = showAlerts ? ['all', 'accident', 'alert', 'stale', 'ok'] : ['all', 'stale', 'ok'];
  const count = (f: StatusFilter) => (f === 'all' ? vehicles.length : vehicles.filter(v => v.status === f).length);
  return (
    <div className="filters">
      <label className="filters__search">
        <span className="sr-only">Buscar por placa</span>
        <input type="search" value={query} placeholder="Buscar placa…" onChange={e => onQuery(e.target.value)} />
      </label>
      <div className="filters__chips" role="group" aria-label="Filtrar por estado">
        {options.map(f => (
          <button key={f} type="button" className="chip" aria-pressed={filter === f} title={f === 'all' ? 'Todos los vehículos' : STATUS_LABEL[f]} onClick={() => onFilter(f)}>
            {SHORT[f]} <span className="chip__n">{count(f)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
