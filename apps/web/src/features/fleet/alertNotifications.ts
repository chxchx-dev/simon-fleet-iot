/** Pure bookkeeping for the alert bell. Ids only; no vehicle data is stored here. */
export interface NotificationState {
  /** False until the first snapshot with data arrives, so existing alerts do not pop a toast. */
  primed: boolean;
  seen: ReadonlySet<string>;
  known: ReadonlySet<string>;
}

export const EMPTY_NOTIFICATIONS: NotificationState = { primed: false, seen: new Set(), known: new Set() };

export interface NotificationUpdate {
  state: NotificationState;
  /** Alert ids that appeared since the last update (after priming). */
  arrived: string[];
}

export function applyAlerts(prev: NotificationState, activeIds: string[], hasSnapshot: boolean): NotificationUpdate {
  if (!hasSnapshot) return { state: prev, arrived: [] };
  const known = new Set(activeIds);
  const arrived = prev.primed ? activeIds.filter(id => !prev.known.has(id)) : [];
  // Forget seen ids that were resolved, so a re-raised alert counts as unread again.
  const seen = new Set([...prev.seen].filter(id => known.has(id)));
  return { state: { primed: true, seen, known }, arrived };
}

export const markAllSeen = (s: NotificationState): NotificationState => ({ ...s, seen: new Set(s.known) });

export const unreadCount = (s: NotificationState): number => [...s.known].filter(id => !s.seen.has(id)).length;

export type NotificationKind = 'accident' | 'fuel';

export interface NotificationItem {
  /** Prefixed by kind so an alert id and an incident id can never collide. */
  id: string;
  kind: NotificationKind;
  plate: string;
}

/** Everything the bell tracks: accidents first (most urgent), then fuel alerts in the given order. */
export function notificationItems(
  alerted: ReadonlyArray<{ plate: string; alert: { id: string } }>,
  accidents: ReadonlyArray<{ plate: string; incident: { id: string } }>,
): NotificationItem[] {
  return [
    ...accidents.map(v => ({ id: `accident:${v.incident.id}`, kind: 'accident' as const, plate: v.plate })),
    ...alerted.map(v => ({ id: `fuel:${v.alert.id}`, kind: 'fuel' as const, plate: v.plate })),
  ];
}

/** Toast text for the items that just arrived, or null when nothing new. */
export function arrivalMessage(items: NotificationItem[], arrived: string[]): string | null {
  const fresh = items.filter(i => arrived.includes(i.id));
  const plates = (kind: NotificationKind) => fresh.filter(i => i.kind === kind).map(i => i.plate);
  const parts: string[] = [];
  const accidents = plates('accident');
  const fuel = plates('fuel');
  if (accidents.length) parts.push(`Accidente reportado: ${accidents.join(', ')}`);
  if (fuel.length) parts.push(`Nueva alerta de combustible: ${fuel.join(', ')}`);
  return parts.length ? parts.join(' · ') : null;
}
