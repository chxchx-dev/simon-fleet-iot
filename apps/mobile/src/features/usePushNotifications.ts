import { useCallback, useEffect, useState } from 'react';
import type { Session } from '@simon/contracts';
import {
  addFleetNotificationListeners,
  canReceivePush,
  disableAdminPush,
  enableAdminPush,
  pushIsEnabled,
  restoreAdminPush,
  type PushResult,
} from './pushNotifications';

export function usePushNotifications(session: Session, onInvalidation: () => void, onOpenVehicle: (vehicleId: string) => void) {
  const isAdmin = canReceivePush(session.role);
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!isAdmin) {
      setEnabled(false);
      setMessage(null);
      return;
    }
    let current = true;
    void pushIsEnabled(session.userId).then(async (preferred) => {
      if (!current) return;
      if (!preferred) {
        setEnabled(false);
        setMessage(null);
        return;
      }
      const result = await restoreAdminPush(session);
      if (!current) return;
      setEnabled(result?.ok ?? false);
      setMessage(result && !result.ok ? result.message : null);
    }).catch(() => {
      if (current) setMessage('No se pudo consultar la preferencia de notificaciones.');
    });
    return () => { current = false; };
  }, [isAdmin, session.token, session.userId, session.role]);

  useEffect(() => {
    if (!isAdmin) return;
    return addFleetNotificationListeners(onInvalidation, () => {
      void restoreAdminPush(session).catch(() => {});
    }, onOpenVehicle);
  }, [isAdmin, onInvalidation, onOpenVehicle, session]);

  const update = useCallback(async (enabledAfterSuccess: boolean, action: () => Promise<PushResult>) => {
    setBusy(true);
    setMessage(null);
    try {
      const result = await action();
      if (result.ok) setEnabled(enabledAfterSuccess);
      setMessage(result.ok ? null : result.message);
    } finally {
      setBusy(false);
    }
  }, []);

  const enable = useCallback(() => update(true, () => enableAdminPush(session)), [session, update]);
  const disable = useCallback(() => update(false, () => disableAdminPush(session)), [session, update]);
  return { enabled, busy, message, enable, disable, isAdmin };
}
