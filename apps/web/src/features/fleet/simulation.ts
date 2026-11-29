import { ApiError } from '@simon/api-client';
import type { Role } from '@simon/contracts';

// Pure logic for the test-only simulation panel: no React, no I/O.

export type SimAction = 'low-fuel' | 'set-fuel' | 'refuel' | 'accident' | 'clear-accident';

export const SIM_ACTION_LABEL: Record<SimAction, string> = {
  'low-fuel': 'Combustible bajo',
  'set-fuel': 'Bajar litros',
  refuel: 'Recargar',
  accident: 'Accidente',
  'clear-accident': 'Resolver accidente',
};

/** The panel exists for this role only; the API also rejects everyone else (403). */
export const canSimulate = (role: Role) => role === 'SuperAdmin';

export const AUTONOMY_MIN = 5;
export const AUTONOMY_MAX = 55;
export const AUTONOMY_DEFAULT = 30;

/** Target autonomy in whole minutes inside the range the API accepts; invalid input falls back to the default. */
export function clampAutonomy(value: number): number {
  if (!Number.isFinite(value)) return AUTONOMY_DEFAULT;
  return Math.min(AUTONOMY_MAX, Math.max(AUTONOMY_MIN, Math.round(value)));
}

export type SimRequestState =
  | { phase: 'idle' }
  | { phase: 'sending'; action: SimAction; plate: string }
  | { phase: 'ok'; action: SimAction; plate: string; message: string }
  | { phase: 'error'; action: SimAction; plate: string; message: string };

export const SIM_IDLE: SimRequestState = { phase: 'idle' };

export function simSuccessMessage(action: SimAction, plate: string, autonomyMinutes?: number, liters?: number): string {
  switch (action) {
    case 'low-fuel': return `${plate}: combustible bajo simulado (autonomía objetivo ${autonomyMinutes ?? AUTONOMY_DEFAULT} min).`;
    case 'set-fuel': return `${plate}: tanque fijado en ${liters ?? 0} L.`;
    case 'refuel': return `${plate}: tanque recargado al 90 %.`;
    case 'accident': return `${plate}: accidente registrado (velocidad 0 km/h).`;
    case 'clear-accident': return `${plate}: accidente resuelto.`;
  }
}

/** Clear, user-facing reason for a failed command. A 401 is handled by the caller (ends the session). */
export function simErrorMessage(action: SimAction, error: unknown): string {
  if (!(error instanceof ApiError)) return 'No se pudo contactar con el servidor. Comprueba tu conexión.';
  switch (error.status) {
    case 409:
      if (error.code === 'accident-already-active' || (error.code === undefined && action === 'accident')) return 'El accidente ya está activo para este vehículo.';
      if (error.code === 'no-active-accident' || (error.code === undefined && action === 'clear-accident')) return 'No hay un accidente activo que resolver.';
      return 'La acción no cambió nada: el estado ya estaba aplicado.';
    case 403:
    case 404:
      return 'Simulación no disponible en este servidor o para esta cuenta (o el vehículo ya no existe).';
    case 400:
      if (error.code?.startsWith('liters')) return 'Los litros deben estar entre 0 y la capacidad del tanque.';
      if (error.code?.startsWith('autonomyMinutes')) return `La autonomía objetivo debe estar entre ${AUTONOMY_MIN} y ${AUTONOMY_MAX} min.`;
      return `Petición rechazada por el servidor${error.code ? ` (${error.code})` : ''}.`;
    case 401:
      return 'Tu sesión expiró. Inicia sesión de nuevo.';
    case 429:
      return 'Demasiadas peticiones. Espera un momento e inténtalo de nuevo.';
    default:
      return `El servidor no pudo aplicar la simulación (HTTP ${error.status}).`;
  }
}
