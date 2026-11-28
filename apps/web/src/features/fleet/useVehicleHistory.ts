'use client';
import { useEffect, useRef, useState } from 'react';
import { ApiError } from '@simon/api-client';
import type { Telemetry } from '@simon/contracts';
import type { FleetData } from './fleetData';
import { trackKey } from './fleetView';

export interface VehicleHistory {
  /** `${vehicleId}:${rangeMinutes}` the readings belong to; '' when nothing is loaded. */
  key: string;
  readings: Telemetry[];
  source: 'network' | 'cache' | null;
  /** Epoch ms when the cached copy on screen was saved; null for network data. */
  cachedAt: number | null;
  loading: boolean;
  error: string;
}

const EMPTY: VehicleHistory = { key: '', readings: [], source: null, cachedAt: null, loading: false, error: '' };

/**
 * Loads history for the selected vehicle and re-fetches whenever its latest
 * reading changes (i.e. after a realtime invalidation reconciled the snapshot).
 */
export function useVehicleHistory(data: FleetData, vehicleId: string | null, rangeMinutes: number, latestRecordedAt: string | null): VehicleHistory {
  const [state, setState] = useState<VehicleHistory>(EMPTY);
  const shownKey = useRef('');

  useEffect(() => {
    if (!vehicleId) { shownKey.current = ''; setState(EMPTY); return; }
    let active = true;
    const range = { minutes: rangeMinutes };
    const key = trackKey(vehicleId, rangeMinutes);
    if (shownKey.current !== key) {
      shownKey.current = key;
      const cached = data.cachedHistory(vehicleId, range);
      setState({ key, readings: cached?.readings ?? [], source: cached ? 'cache' : null, cachedAt: cached?.savedAt ?? null, loading: true, error: '' });
    } else {
      setState(s => ({ ...s, loading: true }));
    }
    data.history(vehicleId, range).then(
      readings => { if (active) setState({ key, readings, source: 'network', cachedAt: null, loading: false, error: '' }); },
      error => {
        if (!active) return;
        const message = error instanceof ApiError
          ? (error.status === 404 ? 'El vehículo ya no existe.' : `No se pudo cargar el histórico (HTTP ${error.status}).`)
          : 'Sin conexión: se muestra el último histórico guardado, si existe.';
        setState(s => ({ ...s, loading: false, error: message }));
      },
    );
    return () => { active = false; };
  }, [data, vehicleId, rangeMinutes, latestRecordedAt]);

  return state;
}
