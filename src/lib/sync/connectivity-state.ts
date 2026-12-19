// src/lib/sync/connectivity-state.ts
//
// Pure derivation of the shell connectivity indicator from browser state,
// backend health reachability and the durable sync queue.

export type ConnectivityState = 'online' | 'offline' | 'degraded' | 'syncing' | 'sync-error';

export interface ConnectivityStateInput {
  browserOnline: boolean;
  reachable: boolean;
  isSyncing: boolean;
  hasSyncError: boolean;
  permanentlyFailedCount: number;
  conflictCount: number;
}

export function deriveConnectivityState(input: ConnectivityStateInput): ConnectivityState {
  if (!input.browserOnline) return 'offline';
  if (!input.reachable) return 'degraded';
  if (input.isSyncing) return 'syncing';
  if (input.hasSyncError || input.permanentlyFailedCount > 0 || input.conflictCount > 0) return 'sync-error';
  return 'online';
}
