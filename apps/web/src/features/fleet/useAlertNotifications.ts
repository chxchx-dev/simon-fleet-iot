'use client';
import { useCallback, useEffect, useState } from 'react';
import { applyAlerts, EMPTY_NOTIFICATIONS, markAllSeen, unreadCount, type NotificationState } from './alertNotifications';
import type { AlertedVehicle } from './fleetView';

/** Unread badge + "new alert" toast, driven by the same snapshot the socket invalidates. */
export function useAlertNotifications(alerted: AlertedVehicle[], hasSnapshot: boolean) {
  const [state, setState] = useState<NotificationState>(EMPTY_NOTIFICATIONS);
  const [toast, setToast] = useState<string | null>(null);
  const key = alerted.map(v => v.alert.id).join('|');

  useEffect(() => {
    const ids = key ? key.split('|') : [];
    setState(prev => {
      const { state: next, arrived } = applyAlerts(prev, ids, hasSnapshot);
      if (arrived.length) {
        const plates = alerted.filter(v => arrived.includes(v.alert.id)).map(v => v.plate);
        setToast(`Nueva alerta de combustible: ${plates.join(', ')}`);
      }
      return next;
    });
    // `alerted` is derived from `key`; depending on it would re-run on every render.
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
