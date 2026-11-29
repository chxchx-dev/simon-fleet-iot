import { describe, expect, it } from 'vitest';
import { applyAlerts, arrivalMessage, EMPTY_NOTIFICATIONS, markAllSeen, notificationItems, unreadCount } from './alertNotifications';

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

describe('accident notifications', () => {
  const fuel = [{ plate: 'BBB222', alert: { id: 'x1' } }];
  const accident = [{ plate: 'AAA111', incident: { id: 'x1' } }];

  it('keeps accident and fuel ids apart even when the raw ids match', () => {
    const items = notificationItems(fuel, accident);
    expect(items.map(i => i.id)).toEqual(['accident:x1', 'fuel:x1']);
  });

  it('does not announce accidents already open at the first snapshot', () => {
    const r = applyAlerts(EMPTY_NOTIFICATIONS, notificationItems([], accident).map(i => i.id), true);
    expect(r.arrived).toEqual([]);
    expect(arrivalMessage(notificationItems([], accident), r.arrived)).toBeNull();
  });

  it('announces a new accident once, with its own message', () => {
    const first = applyAlerts(EMPTY_NOTIFICATIONS, notificationItems(fuel, []).map(i => i.id), true).state;
    const items = notificationItems(fuel, accident);
    const second = applyAlerts(first, items.map(i => i.id), true);
    expect(second.arrived).toEqual(['accident:x1']);
    expect(arrivalMessage(items, second.arrived)).toBe('Accidente reportado: AAA111');
    const third = applyAlerts(second.state, items.map(i => i.id), true);
    expect(third.arrived).toEqual([]);
  });

  it('combines a new accident and a new fuel alert in one message', () => {
    const items = notificationItems(fuel, accident);
    expect(arrivalMessage(items, items.map(i => i.id))).toBe('Accidente reportado: AAA111 · Nueva alerta de combustible: BBB222');
  });
});
