import { AlertTriangle, CheckCircle2, Circle, Clock, Siren, type LucideIcon } from 'lucide-react';
import { STATUS_LABEL, type VehicleStatus } from '../fleetView';

// Status is never color-only: each badge carries an icon glyph and a text label.
const ICON: Record<VehicleStatus, LucideIcon> = { accident: Siren, alert: AlertTriangle, stale: Clock, ok: CheckCircle2, 'no-data': Circle };

export function StatusBadge({ status }: { status: VehicleStatus }) {
  const Icon = ICON[status];
  return (
    <span className={`badge badge--${status}`}>
      <span aria-hidden="true" style={{ display: 'inline-flex' }}><Icon size={13} strokeWidth={2.25} /></span>{STATUS_LABEL[status]}
    </span>
  );
}
