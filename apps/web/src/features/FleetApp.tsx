'use client';
import { useEffect } from 'react';
import Dashboard from './fleet/Dashboard';
import { LoginForm } from './session/LoginForm';
import { useSession } from './session/useSession';

export default function FleetApp() {
  const { ready, session, notice, login, logout } = useSession();

  useEffect(() => {
    // Shell-only service worker (never caches API responses or tokens).
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') navigator.serviceWorker.register('/sw.js').catch(() => {});
  }, []);

  if (!ready) return <p className="boot" role="status">Cargando…</p>;
  // Keyed by identity so no state survives a user or role change.
  if (session) return <Dashboard key={`${session.userId}:${session.role}`} session={session} onLogout={logout} />;
  return <LoginForm onLogin={login} notice={notice} />;
}
