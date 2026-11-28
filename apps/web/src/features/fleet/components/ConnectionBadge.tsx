import { CONNECTION_LABEL, type ConnectionStatus } from '../connection';

export function ConnectionBadge({ status }: { status: ConnectionStatus }) {
  return (
    <p className={`conn conn--${status}`} role="status" aria-live="polite">
      <span className="conn__dot" aria-hidden="true" />
      {CONNECTION_LABEL[status]}
    </p>
  );
}
