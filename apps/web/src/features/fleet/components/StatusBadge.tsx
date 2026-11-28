import { STATUS_LABEL, type VehicleStatus } from '../fleetView';

// Status is never color-only: each badge carries an icon glyph and a text label.
const ICON: Record<VehicleStatus, string> = { alert: '▲', stale: '◷', ok: '●', 'no-data': '○' };

export function StatusBadge({ status }: { status: VehicleStatus }) {
  return (
    <span className={`badge badge--${status}`}>
      <span aria-hidden="true">{ICON[status]}</span> {STATUS_LABEL[status]}
    </span>
  );
}
