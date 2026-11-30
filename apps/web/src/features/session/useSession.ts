'use client';
import { useCallback, useEffect, useState } from 'react';
import { createApi } from '@simon/api-client';
import type { Session } from '@simon/contracts';
import { API_BASE_URL } from '../../lib/config';
import { claimFleetData, clearFleetData } from '../fleet/fleetData';
import { clearSession, isExpired, loadSession, saveSession, tokenExpiresAtMs } from './sessionStore';

export const SESSION_EXPIRED = 'Tu sesión expiró. Inicia sesión de nuevo.';

export interface SessionState {
  /** false until sessionStorage has been read on the client (avoids a login flash). */
  ready: boolean;
  session: Session | null;
  /** Message shown on the login screen after a forced logout. */
  notice: string;
  login(email: string, password: string): Promise<void>;
  logout(reason?: string): void;
}

export function useSession(): SessionState {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [notice, setNotice] = useState('');

  const logout = useCallback((reason?: string) => {
    clearSession();
    clearFleetData();
    setSession(null);
    setNotice(reason ?? '');
  }, []);

  useEffect(() => {
    const saved = loadSession();
    if (saved && isExpired(saved, Date.now())) logout(SESSION_EXPIRED);
    else if (saved) {
      claimFleetData(saved);
      setSession(saved);
    }
    setReady(true);
  }, [logout]);

  // Client-side expiry only improves UX; the API rejects expired tokens regardless.
  useEffect(() => {
    if (!session) return;
    const exp = tokenExpiresAtMs(session.token);
    if (exp === null) return;
    const timer = setTimeout(() => logout(SESSION_EXPIRED), Math.min(Math.max(0, exp - Date.now()), 2_147_483_647));
    return () => clearTimeout(timer);
  }, [session, logout]);

  const login = useCallback(async (email: string, password: string) => {
    const next = await createApi(API_BASE_URL).login(email.trim(), password);
    claimFleetData(next);
    saveSession(next);
    setNotice('');
    setSession(next);
  }, []);

  return { ready, session, notice, login, logout };
}
