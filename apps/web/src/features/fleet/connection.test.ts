import { describe, expect, it } from 'vitest';
import { connectionStatus, toHubState } from './connection';

describe('connectionStatus', () => {
  it('is offline when the browser reports no network', () => {
    expect(connectionStatus({ browserOnline: false, hub: 'connected', lastSyncOk: true })).toBe('offline');
  });
  it('is connecting before the first sync finishes', () => {
    expect(connectionStatus({ browserOnline: true, hub: 'connecting', lastSyncOk: null })).toBe('connecting');
  });
  it('is live only with an open socket and a successful sync', () => {
    expect(connectionStatus({ browserOnline: true, hub: 'connected', lastSyncOk: true })).toBe('live');
  });
  it('does not present polling as live', () => {
    expect(connectionStatus({ browserOnline: true, hub: 'disconnected', lastSyncOk: true })).toBe('reconnecting');
    expect(connectionStatus({ browserOnline: true, hub: 'reconnecting', lastSyncOk: true })).toBe('reconnecting');
  });
  it('is offline when neither REST nor the socket work', () => {
    expect(connectionStatus({ browserOnline: true, hub: 'disconnected', lastSyncOk: false })).toBe('offline');
  });
  it('is reconnecting when the socket is up but REST failed', () => {
    expect(connectionStatus({ browserOnline: true, hub: 'connected', lastSyncOk: false })).toBe('reconnecting');
  });
});

describe('toHubState', () => {
  it.each([
    ['Connected', 'connected'],
    ['Reconnecting', 'reconnecting'],
    ['Connecting', 'connecting'],
    ['Disconnected', 'disconnected'],
    ['Disconnecting', 'disconnected'],
  ])('%s -> %s', (input, expected) => {
    expect(toHubState(input)).toBe(expected);
  });
});
