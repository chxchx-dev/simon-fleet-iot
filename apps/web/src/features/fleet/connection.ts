// Connection state shown to the user. "live" requires an open WebSocket AND a
// successful REST sync: polling alone is never presented as realtime.

export type HubState = 'connecting' | 'connected' | 'reconnecting' | 'disconnected';
export type ConnectionStatus = 'connecting' | 'live' | 'reconnecting' | 'offline';

export interface ConnectionInputs {
  browserOnline: boolean;
  hub: HubState;
  /** null until the first sync attempt finishes. */
  lastSyncOk: boolean | null;
}

export function connectionStatus({ browserOnline, hub, lastSyncOk }: ConnectionInputs): ConnectionStatus {
  if (!browserOnline) return 'offline';
  if (lastSyncOk === null) return 'connecting';
  if (!lastSyncOk && hub !== 'connected') return 'offline';
  if (hub === 'connected' && lastSyncOk) return 'live';
  return 'reconnecting';
}

export const CONNECTION_LABEL: Record<ConnectionStatus, string> = {
  connecting: 'Conectando…',
  live: 'En vivo',
  reconnecting: 'Reconectando · actualización por sondeo',
  offline: 'Sin conexión · datos guardados',
};

/** Maps SignalR's HubConnectionState string values. */
export function toHubState(state: string): HubState {
  switch (state) {
    case 'Connected': return 'connected';
    case 'Reconnecting': return 'reconnecting';
    case 'Connecting': return 'connecting';
    default: return 'disconnected';
  }
}
