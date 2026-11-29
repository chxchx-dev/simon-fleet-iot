'use client';
import { LogOut } from 'lucide-react';
import type { Role } from '@simon/contracts';
import { ConnectionBadge } from './ConnectionBadge';
import { NotificationsMenu } from './NotificationsMenu';
import { ThemeToggle } from './ThemeToggle';
import { BrandLogo } from '../../brand/BrandLogo';
import type { ConnectionStatus } from '../connection';
import { canSeeAlerts, type AccidentVehicle, type AlertedVehicle } from '../fleetView';

export const ROLE_LABEL: Record<Role, string> = { Admin: 'Administrador', SuperAdmin: 'Super administrador', Operator: 'Operador' };

interface Props {
  role: Role;
  status: ConnectionStatus;
  alerted: AlertedVehicle[];
  accidents: AccidentVehicle[];
  unread: number;
  onBellOpen(): void;
  onSelectAlert(id: string): void;
  onLogout(): void;
}

export function TopBar({ role, status, alerted, accidents, unread, onBellOpen, onSelectAlert, onLogout }: Props) {
  const roleLabel = ROLE_LABEL[role] ?? String(role ?? '');
  return (
    <header className="topbar">
      <div className="topbar__brand">
        <BrandLogo size={38} />
        <div>
          <strong className="topbar__name">Simon Fleet</strong>
          <small className="brand">SIMON / FLEET</small>
        </div>
      </div>
      <div className="topbar__actions">
        <ConnectionBadge status={status} />
        <ThemeToggle />
        {canSeeAlerts(role) && <NotificationsMenu alerted={alerted} accidents={accidents} unread={unread} onOpen={onBellOpen} onSelect={onSelectAlert} />}
        <div className="topbar__user">
          <span className="avatar" aria-hidden="true">{roleLabel.charAt(0)}</span>
          <div className="topbar__who">
            <strong>{roleLabel}</strong>
            <small>Sesión activa</small>
          </div>
        </div>
        <button type="button" className="ghost" onClick={onLogout}><LogOut size={16} aria-hidden="true" />Cerrar sesión</button>
      </div>
    </header>
  );
}
