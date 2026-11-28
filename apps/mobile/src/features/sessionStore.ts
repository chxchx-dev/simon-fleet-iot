import * as SecureStore from 'expo-secure-store';
import type { Session } from '@simon/contracts';
import { clearCache } from '../lib/cache';

const KEY = 'session';

export async function loadSession(): Promise<Session | null> {
  try {
    const raw = await SecureStore.getItemAsync(KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as Session;
    return isExpired(s.token) ? null : s;
  } catch {
    return null;
  }
}

export async function saveSession(session: Session): Promise<void> {
  await SecureStore.setItemAsync(KEY, JSON.stringify(session));
}

/** Removes the token and every cached payload. */
export async function endSession(): Promise<void> {
  await SecureStore.deleteItemAsync(KEY).catch(() => {});
  await clearCache();
}

/** Reads `exp` only to avoid reusing a dead token offline; the server still validates. */
function isExpired(token: string): boolean {
  try {
    const part = token.split('.')[1] ?? '';
    const json = JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/'))) as { exp?: number };
    return typeof json.exp !== 'number' || json.exp * 1000 <= Date.now();
  } catch {
    return true;
  }
}
