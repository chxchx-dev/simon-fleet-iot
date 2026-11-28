import { createContext, createElement, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import Storage from 'expo-sqlite/kv-store';

export type Mode = 'light' | 'dark';

// Same palette as the web dashboard. Status colors are always paired with text or an icon.
const light = {
  bg: '#f3f5f8', card: '#ffffff', cardAlt: '#f1f4f8', border: '#dde3ec',
  text: '#1b2433', muted: '#5a6678',
  accent: '#2f5fb3', accentSoft: '#e3ecfa', onAccent: '#ffffff',
  ok: '#1f7a4d', okSoft: '#e4f3ea', stale: '#a8650f', staleSoft: '#fbf0dc', alert: '#b42318', alertSoft: '#fbe9e7', none: '#6b7686',
  yellow: '#c99a1f', green: '#4f9a6b', orange: '#cc7f3a', purple: '#7c6bb8', blue: '#3f78c4',
  overlay: 'rgba(15,23,42,0.35)',
  hero: '#1e3a6e', onHero: '#eaf0fb',
};
const dark: typeof light = {
  bg: '#12171f', card: '#1a212c', cardAlt: '#1f2733', border: '#2c3644',
  text: '#e6ebf2', muted: '#9aa6b8',
  accent: '#7fa8e6', accentSoft: '#223350', onAccent: '#0f1b2e',
  ok: '#5cbf88', okSoft: '#1a2e25', stale: '#d9a441', staleSoft: '#33291a', alert: '#e5766b', alertSoft: '#3a2220', none: '#8592a4',
  yellow: '#d6ac3f', green: '#62b383', orange: '#d98f50', purple: '#a396d6', blue: '#6a9ee0',
  overlay: 'rgba(0,0,0,0.55)',
  hero: '#172236', onHero: '#dfe8f6',
};

export type Palette = typeof light;
export const palettes: Record<Mode, Palette> = { light, dark };
export const radius = { card: 16, tile: 14, pill: 999 };

// A UI preference, not sensitive. It survives logout (see clearCache).
export const THEME_KEY = 'pref:theme';

interface ThemeValue { mode: Mode; colors: Palette; toggle: () => void }
const ThemeContext = createContext<ThemeValue>({ mode: 'light', colors: light, toggle: () => {} });

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<Mode>('light');
  useEffect(() => {
    void Storage.getItem(THEME_KEY).then((v) => { if (v === 'dark') setMode('dark'); }).catch(() => {});
  }, []);
  const toggle = useCallback(() => {
    setMode((m) => {
      const next: Mode = m === 'dark' ? 'light' : 'dark';
      void Storage.setItem(THEME_KEY, next).catch(() => {});
      return next;
    });
  }, []);
  const value = useMemo(() => ({ mode, colors: palettes[mode], toggle }), [mode, toggle]);
  return createElement(ThemeContext.Provider, { value }, children);
}

export const useTheme = () => useContext(ThemeContext);
