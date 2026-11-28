import { describe, expect, it } from 'vitest';
import { applyAlerts, EMPTY_NOTIFICATIONS, markAllSeen, unreadCount } from './alertNotifications';

describe('alert notifications', () => {
  it('ignores updates until a snapshot exists', () => {
    const r = applyAlerts(EMPTY_NOTIFICATIONS, ['a'], false);
    expect(r.state.primed).toBe(false);
    expect(r.arrived).toEqual([]);
  });

  it('counts initial alerts as unread but does not announce them as new', () => {
    const r = applyAlerts(EMPTY_NOTIFICATIONS, ['a', 'b'], true);
    expect(r.arrived).toEqual([]);
    expect(unreadCount(r.state)).toBe(2);
  });

  it('announces alerts that arrive after priming, once', () => {
    const first = applyAlerts(EMPTY_NOTIFICATIONS, ['a'], true).state;
    const second = applyAlerts(first, ['a', 'b'], true);
    expect(second.arrived).toEqual(['b']);
    expect(applyAlerts(second.state, ['a', 'b'], true).arrived).toEqual([]);
  });

  it('marks everything seen and re-counts a re-raised alert', () => {
    let s = applyAlerts(EMPTY_NOTIFICATIONS, ['a'], true).state;
    s = markAllSeen(s);
    expect(unreadCount(s)).toBe(0);
    s = applyAlerts(s, [], true).state;
    const again = applyAlerts(s, ['a'], true);
    expect(again.arrived).toEqual(['a']);
    expect(unreadCount(again.state)).toBe(1);
  });
});
