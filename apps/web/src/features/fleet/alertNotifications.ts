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
