import { describe, expect, it } from 'vitest';
import { ApiError } from '@simon/api-client';
import { isExpired, loginErrorMessage, parseSession, tokenExpiresAtMs } from './sessionStore';

const b64url = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
const token = (claims: object) => `${b64url({ alg: 'HS256', typ: 'JWT' })}.${b64url(claims)}.signature`;

describe('parseSession', () => {
  it('accepts a well-formed session', () => {
    const s = { token: 't', userId: 'u', role: 'Operator' };
    expect(parseSession(JSON.stringify(s))).toEqual(s);
  });
  it.each([null, '', 'not json', '{"token":"t","userId":"u","role":"Root"}', '{"userId":"u","role":"Admin"}'])('rejects %s', raw => {
    expect(parseSession(raw)).toBeNull();
  });
  it('restores a SuperAdmin session after a reload', () => {
    const s = { token: 't', userId: 'u', role: 'SuperAdmin' };
    expect(parseSession(JSON.stringify(s))).toEqual(s);
  });
  it('drops unknown fields', () => {
    expect(parseSession('{"token":"t","userId":"u","role":"Admin","extra":1}')).toEqual({ token: 't', userId: 'u', role: 'Admin' });
  });
});

describe('tokenExpiresAtMs', () => {
  it('reads exp in milliseconds', () => {
    expect(tokenExpiresAtMs(token({ exp: 1_800_000_000 }))).toBe(1_800_000_000_000);
  });
  it('returns null for malformed tokens or missing exp', () => {
    expect(tokenExpiresAtMs('nope')).toBeNull();
    expect(tokenExpiresAtMs('a.%%%.c')).toBeNull();
    expect(tokenExpiresAtMs(token({ sub: 'x' }))).toBeNull();
    expect(tokenExpiresAtMs(token({ exp: 'soon' }))).toBeNull();
  });
});

describe('isExpired', () => {
  const session = { token: token({ exp: 1_000 }), userId: 'u', role: 'Admin' as const };
  it('compares exp with now', () => {
    expect(isExpired(session, 999_000)).toBe(false);
    expect(isExpired(session, 1_000_000)).toBe(true);
  });
  it('defers to the server when exp is unknown', () => {
    expect(isExpired({ ...session, token: 'opaque' }, Date.now())).toBe(false);
  });
});

describe('loginErrorMessage', () => {
  it('distinguishes credentials, rate limit and network errors', () => {
    expect(loginErrorMessage(new ApiError(401))).toMatch(/incorrectos/);
    expect(loginErrorMessage(new ApiError(429))).toMatch(/Demasiados intentos/);
    expect(loginErrorMessage(new TypeError('Failed to fetch'))).toMatch(/conexión/);
  });
});
