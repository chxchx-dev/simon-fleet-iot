'use client';
import { useSyncExternalStore } from 'react';

export type Theme = 'light' | 'dark';
// Not sensitive (a UI preference), so localStorage is fine; tokens never go there.
export const THEME_KEY = 'simon.theme';

/** Runs before first paint (inlined in the layout) to avoid a light-to-dark flash. */
export const THEME_INIT_SCRIPT = `try{var t=localStorage.getItem('${THEME_KEY}');document.documentElement.dataset.theme=t==='dark'?'dark':'light'}catch(e){document.documentElement.dataset.theme='light'}`;

function read(): Theme {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

const listeners = new Set<() => void>();

export function setTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
  try { localStorage.setItem(THEME_KEY, theme); } catch { /* storage unavailable: keep for this session */ }
  listeners.forEach(l => l());
}

export function useTheme(): Theme {
  return useSyncExternalStore(
    cb => { listeners.add(cb); return () => { listeners.delete(cb); }; },
    read,
    () => 'light',
  );
}
