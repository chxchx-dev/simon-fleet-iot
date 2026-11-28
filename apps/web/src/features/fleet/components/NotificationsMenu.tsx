'use client';
import { useEffect, useId, useRef, useState } from 'react';
import { Bell } from 'lucide-react';
import { formatFriendly, formatUtc } from '../../../lib/time';
import type { AlertedVehicle } from '../fleetView';

interface Props {
  alerted: AlertedVehicle[];
  unread: number;
  onOpen(): void;
  onSelect(id: string): void;
}

/** Bell with the active fuel alerts. Rendered for admins only; operators never get alert data. */
export function NotificationsMenu({ alerted, unread, onOpen, onSelect }: Props) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [open]);

  const toggle = () => { if (!open) onOpen(); setOpen(o => !o); };
  const label = unread > 0 ? `Alertas, ${unread} sin leer` : 'Alertas';

  return (
    <div className="menu" ref={root}>
      <button type="button" className="icon-btn" aria-label={label} aria-expanded={open} aria-controls={panelId} onClick={toggle}>
        <Bell size={20} aria-hidden="true" />
        {alerted.length > 0 && <span className={unread > 0 ? 'bell-count bell-count--unread' : 'bell-count'} aria-hidden="true">{alerted.length}</span>}
      </button>
      {open && (
        <section id={panelId} className="popover" aria-label="Alertas predictivas de combustible">
          <h2 className="popover__title">Alertas</h2>
          <p className="muted small">Autonomía estimada menor a 60 min según el consumo reciente.</p>
          <div aria-live="polite" aria-relevant="additions removals">
            {alerted.length === 0 ? <p>Sin alertas activas.</p> : (
              <ul className="alerts">
                {alerted.map(v => (
                  <li key={v.alert.id} className="alert">
                    <button type="button" className="link" onClick={() => { onSelect(v.id); setOpen(false); }}>{v.plate}</button>
                    <span>Autonomía ≈ <strong>{v.alert.autonomyMinutes.toFixed(0)} min</strong></span>
                    <small>Desde <time dateTime={v.alert.createdAt} title={formatUtc(v.alert.createdAt)}>{formatFriendly(v.alert.createdAt)}</time></small>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
