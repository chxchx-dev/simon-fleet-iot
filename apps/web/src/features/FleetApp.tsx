'use client';
import { useEffect } from 'react';
import Dashboard from './fleet/Dashboard';
import { shareLoadedAssets } from '../lib/shellCache';
import { LoginForm } from './session/LoginForm';
import { useSession } from './session/useSession';

export default function FleetApp() {
  const { ready, session, notice, login, logout } = useSession();

  useEffect(() => {
    // Shell-only service worker (never caches API responses or tokens).
    if (!('serviceWorker' in navigator)) return;
    if (process.env.NODE_ENV === 'production') {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    } else {
      // Dev chunks are not content-hashed: a worker left over from a production run would serve stale UI.
      void navigator.serviceWorker.getRegistrations().then(rs => rs.forEach(r => void r.unregister()));
      void caches.keys().then(keys => keys.filter(k => k.startsWith('simon-shell-')).forEach(k => void caches.delete(k)));
    }
  }, []);

  const signedIn = session !== null;
  useEffect(() => {
    // Once the dashboard (and its on-demand chunks) has loaded, let the worker store them for offline reloads.
    if (!signedIn || process.env.NODE_ENV !== 'production') return;
    const timer = setTimeout(() => { void shareLoadedAssets().catch(() => {}); }, 3000);
    return () => clearTimeout(timer);
  }, [signedIn]);

  if (!ready) return <p className="boot" role="status">Cargando…</p>;
  // Keyed by identity so no state survives a user or role change.
  if (session) return <Dashboard key={`${session.userId}:${session.role}`} session={session} onLogout={logout} />;
  return <LoginForm onLogin={login} notice={notice} />;
}
