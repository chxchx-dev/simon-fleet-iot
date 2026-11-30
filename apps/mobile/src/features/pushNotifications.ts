import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import type { Session } from '@simon/contracts';
import { createApi } from '@simon/api-client';
import { API_URL } from '../lib/config';
import { vehicleIdFromPushData } from '../lib/pushTarget';

const TOKEN_KEY = 'push.expo-token';
const preferenceKey = (userId: string) => `push.enabled.${userId}`;
const ANDROID_CHANNEL = 'fleet-alerts';

export type PushResult = { ok: true } | { ok: false; message: string };

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

export function canReceivePush(role: Session['role']): boolean {
  return role === 'Admin' || role === 'SuperAdmin';
}

export async function pushIsEnabled(userId: string): Promise<boolean> {
  return (await SecureStore.getItemAsync(preferenceKey(userId))) === 'true';
}

export async function enableAdminPush(session: Session): Promise<PushResult> {
  if (!canReceivePush(session.role)) return { ok: false, message: 'Las notificaciones push están disponibles solo para administradores.' };
  if (Platform.OS !== 'android') return { ok: false, message: 'Las notificaciones push están configuradas para Android.' };
  if (!Device.isDevice) return { ok: false, message: 'Prueba las notificaciones en un teléfono Android con el build de desarrollo.' };

  const projectId = Constants.easConfig?.projectId
    ?? (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId;
  if (!projectId) return { ok: false, message: 'Falta vincular el proyecto EAS para obtener el token push.' };

  try {
    await Notifications.setNotificationChannelAsync(ANDROID_CHANNEL, {
      name: 'Alertas de flota',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#193451',
    });
    let permission = await Notifications.getPermissionsAsync();
    if (!permission.granted) permission = await Notifications.requestPermissionsAsync();
    if (!permission.granted) return { ok: false, message: 'No se concedió permiso para mostrar notificaciones.' };

    const expoPushToken = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
    await createApi(API_URL, session.token).registerPushToken(expoPushToken);
    await SecureStore.setItemAsync(TOKEN_KEY, expoPushToken);
    await SecureStore.setItemAsync(preferenceKey(session.userId), 'true');
    return { ok: true };
  } catch {
    return { ok: false, message: 'No se pudieron registrar las notificaciones. Revisa la conexión y vuelve a intentar.' };
  }
}

export async function disableAdminPush(session: Session): Promise<PushResult> {
  try {
    const expoPushToken = await SecureStore.getItemAsync(TOKEN_KEY);
    if (expoPushToken) await createApi(API_URL, session.token).revokePushToken(expoPushToken);
    await SecureStore.deleteItemAsync(TOKEN_KEY);
    await SecureStore.deleteItemAsync(preferenceKey(session.userId));
    return { ok: true };
  } catch {
    return { ok: false, message: 'No se pudo revocar el registro en el servidor. Mantén la conexión e inténtalo otra vez.' };
  }
}

/** Best-effort revoke on logout; keep the local token if offline so the next login can clean it up. */
export async function revokePushBeforeLogout(session: Session): Promise<void> {
  const expoPushToken = await SecureStore.getItemAsync(TOKEN_KEY).catch(() => null);
  if (!expoPushToken) return;
  try {
    await createApi(API_URL, session.token).revokePushToken(expoPushToken);
    await SecureStore.deleteItemAsync(TOKEN_KEY);
  } catch {
    // Sign-out must still complete. A later authenticated login retries the revoke.
  }
}

/** An operator session must remove any old installation token before showing the dashboard. */
export async function revokeOldPushForOperator(session: Session): Promise<boolean> {
  if (canReceivePush(session.role)) return true;
  const expoPushToken = await SecureStore.getItemAsync(TOKEN_KEY).catch(() => null);
  if (!expoPushToken) return true;
  try {
    await createApi(API_URL, session.token).revokePushToken(expoPushToken);
    await SecureStore.deleteItemAsync(TOKEN_KEY);
    return true;
  } catch {
    return false;
  }
}

export async function restoreAdminPush(session: Session): Promise<PushResult | null> {
  if (!canReceivePush(session.role) || !(await pushIsEnabled(session.userId))) return null;
  const permission = await Notifications.getPermissionsAsync().catch(() => null);
  if (!permission?.granted) return { ok: false, message: 'El permiso del sistema está desactivado. Actívalo para recibir push.' };
  return enableAdminPush(session);
}

export function addFleetNotificationListeners(onInvalidation: () => void, onTokenRefresh: () => void, onOpenVehicle: (vehicleId: string) => void) {
  const open = (response: Notifications.NotificationResponse) => {
    onInvalidation();
    const vehicleId = vehicleIdFromPushData(response.notification.request.content.data);
    if (vehicleId) onOpenVehicle(vehicleId);
  };
  const received = Notifications.addNotificationReceivedListener(() => onInvalidation());
  const tapped = Notifications.addNotificationResponseReceivedListener(open);
  const tokenChanged = Notifications.addPushTokenListener(onTokenRefresh);
  void Notifications.getLastNotificationResponseAsync().then((response) => {
    if (response) open(response);
  }).catch(() => {});
  return () => {
    received.remove();
    tapped.remove();
    tokenChanged.remove();
  };
}
