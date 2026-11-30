import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, createApi } from '@simon/api-client';
import { AUTONOMY_DEFAULT, canSimulate, clampAutonomy, simErrorMessage, simSuccessMessage } from './simulation';

describe('canSimulate', () => {
  it('is reserved to SuperAdmin', () => {
    expect(canSimulate('SuperAdmin')).toBe(true);
    expect(canSimulate('Admin')).toBe(false);
    expect(canSimulate('Operator')).toBe(false);
  });
});

describe('clampAutonomy', () => {
  it('keeps whole minutes inside 5..55 and falls back to the default', () => {
    expect(clampAutonomy(30)).toBe(30);
    expect(clampAutonomy(1)).toBe(5);
    expect(clampAutonomy(90)).toBe(55);
    expect(clampAutonomy(12.6)).toBe(13);
    expect(clampAutonomy(Number('abc'))).toBe(AUTONOMY_DEFAULT);
  });
});

describe('simErrorMessage', () => {
  it('explains 409 conflicts by the server code', () => {
    expect(simErrorMessage('accident', new ApiError(409, 'accident-already-active'))).toMatch(/ya está activo/);
    expect(simErrorMessage('clear-accident', new ApiError(409, 'no-active-accident'))).toMatch(/No hay un accidente activo/);
  });
  it('falls back to the action when the 409 body is missing', () => {
    expect(simErrorMessage('accident', new ApiError(409))).toMatch(/ya está activo/);
    expect(simErrorMessage('clear-accident', new ApiError(409))).toMatch(/No hay un accidente activo/);
  });
  it('reports 403 and 404 as simulation not available', () => {
    expect(simErrorMessage('refuel', new ApiError(403))).toMatch(/Simulación no disponible/);
    expect(simErrorMessage('low-fuel', new ApiError(404))).toMatch(/Simulación no disponible/);
  });
  it('shows the 400 reason and network failures clearly', () => {
    expect(simErrorMessage('low-fuel', new ApiError(400, 'autonomyMinutes must be between 5 and 55'))).toBe('La autonomía objetivo debe estar entre 5 y 55 min.');
    expect(simErrorMessage('refuel', new ApiError(400, 'Duplicate'))).toBe('Petición rechazada por el servidor (Duplicate).');
    expect(simErrorMessage('refuel', new TypeError('Failed to fetch'))).toMatch(/No se pudo contactar/);
    expect(simErrorMessage('refuel', new ApiError(500))).toMatch(/HTTP 500/);
  });
});

describe('simSuccessMessage', () => {
  it('names the vehicle and the result', () => {
    expect(simSuccessMessage('low-fuel', 'AAA111', 20)).toContain('20 min');
    expect(simSuccessMessage('accident', 'AAA111')).toContain('AAA111');
  });
});

describe('api client simulation calls', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('posts without body to the expected routes, with the bearer token', async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify({ status: 'done', vehicleId: 'v1' }), { status: 200 });
    }));
    const api = createApi('http://api', 't0k');
    await expect(api.sim.lowFuel('v1', 20)).resolves.toEqual({ status: 'done', vehicleId: 'v1' });
    await api.sim.lowFuel('v1');
    await api.sim.refuel('v1');
    await api.sim.accident('v1');
    await api.sim.clearAccident('v1');
    expect(calls.map(c => c.url)).toEqual([
      'http://api/api/v1/sim/vehicles/v1/low-fuel?autonomyMinutes=20',
      'http://api/api/v1/sim/vehicles/v1/low-fuel',
      'http://api/api/v1/sim/vehicles/v1/refuel',
      'http://api/api/v1/sim/vehicles/v1/accident',
      'http://api/api/v1/sim/vehicles/v1/accident/clear',
    ]);
    expect(calls.every(c => c.init.method === 'POST' && c.init.body === undefined)).toBe(true);
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBe('Bearer t0k');
  });

  it('surfaces 409 as ApiError with status and server code', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ status: 'accident-already-active', vehicleId: 'v1' }), { status: 409 })));
    const error = await createApi('http://api', 't').sim.accident('v1').catch(e => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(409);
    expect(error.code).toBe('accident-already-active');
  });

  it('keeps ApiError.status when the error body is empty', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 404 })));
    const error = await createApi('http://api', 't').sim.refuel('v1').catch(e => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(404);
    expect(error.code).toBeUndefined();
  });
});
