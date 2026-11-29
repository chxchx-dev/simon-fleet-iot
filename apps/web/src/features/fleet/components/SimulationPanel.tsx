'use client';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ApiError, createApi } from '@simon/api-client';
import type { Session } from '@simon/contracts';
import { CheckCircle2, FlaskConical, Fuel, LoaderCircle, ShieldCheck, Siren, TriangleAlert, type LucideIcon } from 'lucide-react';
import { API_BASE_URL } from '../../../lib/config';
import { STATUS_LABEL, type VehicleView } from '../fleetView';
import {
  AUTONOMY_DEFAULT, AUTONOMY_MAX, AUTONOMY_MIN, clampAutonomy, SIM_ACTION_LABEL, SIM_IDLE,
  simErrorMessage, simSuccessMessage, type SimAction, type SimRequestState,
} from '../simulation';

interface Props {
  session: Session;
  vehicles: VehicleView[];
  /** Vehicle selected in the dashboard; when null the panel offers its own picker. */
  selectedId: string | null;
  /** False while the browser or the API is unreachable: commands are disabled. */
  online: boolean;
  /** Asks for a re-sync after a command (the server also sends an invalidation). */
  onApplied(): void;
  onUnauthorized(): void;
}

const ICON: Record<SimAction, LucideIcon> = { 'low-fuel': Fuel, 'set-fuel': Fuel, refuel: Fuel, accident: Siren, 'clear-accident': ShieldCheck };

/**
 * Test-only controls, mounted for the SuperAdmin role only. Every command goes to the API,
 * which authorizes it again, persists the change and notifies; nothing is simulated locally.
 */
export function SimulationPanel({ session, vehicles, selectedId, online, onApplied, onUnauthorized }: Props) {
  const api = useMemo(() => createApi(API_BASE_URL, session.token), [session.token]);
  const [pickedId, setPickedId] = useState('');
  const [autonomy, setAutonomy] = useState(String(AUTONOMY_DEFAULT));
  const [liters, setLiters] = useState('5');
  const [request, setRequest] = useState<SimRequestState>(SIM_IDLE);
  const sending = useRef(false);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);
  const pickerId = useId();
  const autonomyId = useId();
  const hintId = useId();
  const litersId = useId();
  const ids = { liters: litersId, picker: pickerId, autonomy: autonomyId, hint: hintId };

  const target = vehicles.find(v => v.id === (selectedId ?? pickedId)) ?? null;
  const busy = request.phase === 'sending';
  const disabled = !online || busy || target === null;

  async function run(action: SimAction) {
    if (!target || sending.current || !online) return;
    sending.current = true;
    const minutes = clampAutonomy(Number(autonomy));
    const litres = Math.max(0, Number(liters) || 0);
    if (action === 'low-fuel') setAutonomy(String(minutes));
    setRequest({ phase: 'sending', action, plate: target.plate });
    try {
      if (action === 'low-fuel') await api.sim.lowFuel(target.id, minutes);
      else if (action === 'set-fuel') await api.sim.setFuel(target.id, litres);
      else if (action === 'refuel') await api.sim.refuel(target.id);
      else if (action === 'accident') await api.sim.accident(target.id);
      else await api.sim.clearAccident(target.id);
      if (!alive.current) return;
      setRequest({ phase: 'ok', action, plate: target.plate, message: simSuccessMessage(action, target.plate, minutes, litres) });
      onApplied();
    } catch (error) {
      if (!alive.current) return;
      if (error instanceof ApiError && error.status === 401) { onUnauthorized(); return; }
      setRequest({ phase: 'error', action, plate: target.plate, message: simErrorMessage(action, error) });
    } finally {
      sending.current = false;
    }
  }

  const button = (action: SimAction, extraClass = '') => {
    const Icon = ICON[action];
    const active = busy && request.action === action;
    return (
      <button type="button" className={`sim__btn ${extraClass}`.trim()} disabled={disabled} aria-describedby={ids.hint} onClick={() => void run(action)}>
        {active ? <LoaderCircle size={16} aria-hidden="true" className="spin" /> : <Icon size={16} aria-hidden="true" />}
        {SIM_ACTION_LABEL[action]}
      </button>
    );
  };

  return (
    <details className="panel sim">
      <summary className="sim__summary">
        <FlaskConical size={18} aria-hidden="true" />
        <span>Simulación de pruebas</span>
        <small className="muted">Solo super administrador</small>
      </summary>

      <p className="callout callout--stale sim__warning">
        <TriangleAlert size={18} aria-hidden="true" />
        <span><strong>Solo para pruebas:</strong> los datos simulados quedan guardados y los ven todos los usuarios.</span>
      </p>

      <div className="sim__target">
        {selectedId !== null ? (
          <p>Vehículo: <strong>{target?.plate ?? 'no disponible'}</strong>{target && <> · estado actual: {STATUS_LABEL[target.status]}</>}</p>
        ) : (
          <label htmlFor={ids.picker} className="sim__field">
            <span>Vehículo</span>
            <select id={ids.picker} value={pickedId} onChange={e => setPickedId(e.target.value)} disabled={busy}>
              <option value="">Elige un vehículo…</option>
              {vehicles.map(v => <option key={v.id} value={v.id}>{v.plate} · {STATUS_LABEL[v.status]}</option>)}
            </select>
          </label>
        )}
      </div>

      <div className="sim__actions" role="group" aria-label="Acciones de simulación">
        <div className="sim__fuel">
          <label htmlFor={ids.autonomy} className="sim__field">
            <span>Autonomía objetivo (minutos)</span>
            <input id={ids.autonomy} type="number" inputMode="numeric" min={AUTONOMY_MIN} max={AUTONOMY_MAX} step={1}
              value={autonomy} disabled={busy} onChange={e => setAutonomy(e.target.value)}
              onBlur={() => setAutonomy(String(clampAutonomy(Number(autonomy))))} />
          </label>
          {button('low-fuel')}
        </div>
        <div className="sim__fuel">
          <label htmlFor={ids.liters} className="sim__field">
            <span>Litros en el tanque</span>
            <input id={ids.liters} type="number" inputMode="decimal" min={0} step={0.5} value={liters} disabled={busy} onChange={e => setLiters(e.target.value)} />
          </label>
          {button('set-fuel')}
        </div>
        {button('refuel')}
        {button('accident', 'sim__btn--danger')}
        {button('clear-accident')}
      </div>

      <p id={ids.hint} className="muted small">
        {!online
          ? 'Sin conexión con el servidor: la simulación necesita red y se reactivará al reconectar.'
          : target === null
            ? 'Elige un vehículo en la lista, en el mapa o en el selector para simular.'
            : `Rango de autonomía: ${AUTONOMY_MIN}–${AUTONOMY_MAX} min. El tablero se actualiza cuando el servidor confirma el cambio.`}
      </p>

      <div aria-live="polite">
        {request.phase === 'sending' && (
          <p className="callout callout--info" role="status"><LoaderCircle size={18} aria-hidden="true" className="spin" /><span>Enviando «{SIM_ACTION_LABEL[request.action]}» para {request.plate}…</span></p>
        )}
        {request.phase === 'ok' && (
          <p className="callout callout--ok" role="status"><CheckCircle2 size={18} aria-hidden="true" /><span><strong>Hecho.</strong> {request.message}</span></p>
        )}
        {request.phase === 'error' && (
          <p className="callout callout--alert" role="alert"><TriangleAlert size={18} aria-hidden="true" /><span><strong>No se aplicó «{SIM_ACTION_LABEL[request.action]}».</strong> {request.message}</span></p>
        )}
      </div>
    </details>
  );
}
