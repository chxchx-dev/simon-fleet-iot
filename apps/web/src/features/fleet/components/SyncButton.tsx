'use client';
import { useEffect, useRef, useState } from 'react';
import { Check, RefreshCw, TriangleAlert } from 'lucide-react';

interface Props {
  syncing: boolean;
  onRefresh(): Promise<boolean>;
}

type Outcome = 'ok' | 'fail' | null;

/** Manual "sync now" for emergencies: shows progress and the result, never fakes success. */
export function SyncButton({ syncing, onRefresh }: Props) {
  const [outcome, setOutcome] = useState<Outcome>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const click = async () => {
    clearTimeout(timer.current);
    setOutcome(null);
    const ok = await onRefresh();
    setOutcome(ok ? 'ok' : 'fail');
    timer.current = setTimeout(() => setOutcome(null), 5000);
  };

  return (
    <div className="syncbtn">
      <button type="button" className="syncbtn__btn" onClick={() => void click()} disabled={syncing}>
        <RefreshCw size={16} aria-hidden="true" className={syncing ? 'spin' : undefined} />
        {syncing ? 'Sincronizando…' : 'Sincronizar ahora'}
      </button>
      <span className="syncbtn__result" role="status" aria-live="polite">
        {!syncing && outcome === 'ok' && <span className="syncbtn__ok"><Check size={14} aria-hidden="true" />Datos al día</span>}
        {!syncing && outcome === 'fail' && <span className="syncbtn__fail"><TriangleAlert size={14} aria-hidden="true" />Sin respuesta del servidor. Se muestran los últimos datos guardados.</span>}
      </span>
    </div>
  );
}
