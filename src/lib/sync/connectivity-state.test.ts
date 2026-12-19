import { describe, expect, it } from 'vitest';
import { deriveConnectivityState } from './connectivity-state';

const base = {
  browserOnline: true,
  reachable: true,
  isSyncing: false,
  hasSyncError: false,
  permanentlyFailedCount: 0,
  conflictCount: 0,
};

describe('deriveConnectivityState', () => {
  it('prioritises browser offline over backend reachability', () => {
    expect(deriveConnectivityState({ ...base, browserOnline: false, reachable: false })).toBe('offline');
  });

  it('reports degraded when the browser is online but the backend is unreachable', () => {
    expect(deriveConnectivityState({ ...base, reachable: false, isSyncing: true })).toBe('degraded');
  });

  it('reports syncing while the queue drains', () => {
    expect(deriveConnectivityState({ ...base, isSyncing: true, hasSyncError: true })).toBe('syncing');
  });

  it('reports sync-error for failures, conflicts or permanent failures', () => {
    expect(deriveConnectivityState({ ...base, hasSyncError: true })).toBe('sync-error');
    expect(deriveConnectivityState({ ...base, conflictCount: 2 })).toBe('sync-error');
    expect(deriveConnectivityState({ ...base, permanentlyFailedCount: 1 })).toBe('sync-error');
  });

  it('reports online when connected with a clean queue', () => {
    expect(deriveConnectivityState(base)).toBe('online');
  });
});
