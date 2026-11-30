import { ApiError } from '@simon/api-client';
import type { Role, Session } from '@simon/contracts';

// The session lives in sessionStorage only (tab-scoped, cleared when the tab closes).
// Tokens are never written to localStorage and never logged.
const SESSION_KEY = 'simon:session';
const ROLES: readonly Role[] = ['Admin', 'SuperAdmin', 'Operator'];

export function parseSession(raw: string | null): Session | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<Session>;
    if (typeof value.token !== 'string' || typeof value.userId !== 'string' || !ROLES.includes(value.role as Role)) return null;
    return { token: value.token, userId: value.userId, role: value.role as Role };
  } catch {
    return null;
  }
}

/**
 * Reads the `exp` claim (seconds since epoch) to schedule a client-side logout.
 * This is NOT validation: the API verifies signature and expiry on every request.
 */
export function tokenExpiresAtMs(token: string): number | null {
  const payload = token.split('.')[1];
  if (!payload) return null;
  try {
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(payload.length / 4) * 4, '=');
    const claims = JSON.parse(atob(base64)) as { exp?: unknown };
    return typeof claims.exp === 'number' && Number.isFinite(claims.exp) ? claims.exp * 1000 : null;
  } catch {
    return null;
  }
}

export function isExpired(session: Session, nowMs: number): boolean {
  const exp = tokenExpiresAtMs(session.token);
  return exp !== null && exp <= nowMs;
}

export function loadSession(): Session | null {
  try {
    return parseSession(sessionStorage.getItem(SESSION_KEY));
  } catch {
    return null;
  }
}

export function saveSession(session: Session): void {
  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    /* Storage unavailable: the session stays in memory for this page only. */
  }
}

export function clearSession(): void {
  try {
    sessionStorage.removeItem(SESSION_KEY);
  } catch {
    /* Storage unavailable. */
  }
}

export function loginErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401) return 'Correo o contraseña incorrectos.';
    if (error.status === 429) return 'Demasiados intentos. Espera un minuto e inténtalo de nuevo.';
    if (error.status === 400) return 'Revisa el formato del correo y la contraseña.';
    return `El servidor no pudo procesar el inicio de sesión (HTTP ${error.status}).`;
  }
  return 'No se pudo contactar con el servidor. Comprueba tu conexión.';
}
