'use client';
import { useCallback, useEffect, useState } from 'react';
import { applyAlerts, arrivalMessage, EMPTY_NOTIFICATIONS, markAllSeen, notificationItems, unreadCount, type NotificationState } from './alertNotifications';
import type { AccidentVehicle, AlertedVehicle } from './fleetView';

/** Unread badge + "new alert / accident" toast, driven by the same snapshot the socket invalidates. */
export function useAlertNotifications(alerted: AlertedVehicle[], accidents: AccidentVehicle[], hasSnapshot: boolean) {
  const [state, setState] = useState<NotificationState>(EMPTY_NOTIFICATIONS);
  const [toast, setToast] = useState<string | null>(null);
  const items = notificationItems(alerted, accidents);
  const key = items.map(i => i.id).join('|');

  useEffect(() => {
    const ids = key ? key.split('|') : [];
    setState(prev => {
      const { state: next, arrived } = applyAlerts(prev, ids, hasSnapshot);
      const message = arrivalMessage(items, arrived);
      if (message) setToast(message);
      return next;
    });
    // `items` is derived from `key`; depending on it would re-run on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, hasSnapshot]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 8000);
    return () => clearTimeout(t);
  }, [toast]);

  return {
    unread: unreadCount(state),
    toast,
    dismissToast: useCallback(() => setToast(null), []),
    markSeen: useCallback(() => setState(markAllSeen), []),
  };
}
