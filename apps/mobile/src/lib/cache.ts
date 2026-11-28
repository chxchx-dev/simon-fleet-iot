import Storage from 'expo-sqlite/kv-store';
import { CACHE_MAX_AGE_MS } from './config';
import { isFresh } from './time';
import { THEME_KEY } from '../theme';

// Cache of already-authorised API responses (operators only ever store masked ids and
// no alerts). Keys include user and role; everything is wiped on logout/identity change.
interface Entry<T> { v: 1; savedAt: number; data: T }

export interface Cached<T> { savedAt: number; data: T }

export async function readCache<T>(key: string): Promise<Cached<T> | null> {
  try {
    const raw = await Storage.getItem(key);
    if (raw === null) return null;
    const e = JSON.parse(raw) as Partial<Entry<T>> | null;
    if (!e || e.v !== 1 || typeof e.savedAt !== 'number' || !('data' in e) || !isFresh(e.savedAt, Date.now(), CACHE_MAX_AGE_MS)) {
      await Storage.removeItem(key);
      return null;
    }
    return { savedAt: e.savedAt, data: e.data as T };
  } catch {
    return null;
  }
}

export async function writeCache<T>(key: string, data: T): Promise<void> {
  try {
    await Storage.setItem(key, JSON.stringify({ v: 1, savedAt: Date.now(), data } satisfies Entry<T>));
  } catch {
    /* The app keeps working from the network. */
  }
}

export async function clearCache(): Promise<void> {
  try {
    // The theme is a UI preference, not user data: keep it across logout.
    const theme = await Storage.getItem(THEME_KEY);
    await Storage.clear();
    if (theme !== null) await Storage.setItem(THEME_KEY, theme);
  } catch { /* ignore */ }
}

export const snapshotKey = (userId: string, role: string) => `snapshot:${userId}:${role}`;
export const historyKey = (userId: string, role: string, vehicleId: string) => `history:${userId}:${role}:${vehicleId}`;
