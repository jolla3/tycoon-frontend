'use client';

// src/lib/sync/connectivity.ts
//
// Section 6 of this pass: navigator.onLine only tells you the device has
// SOME network interface up — it says nothing about whether the backend
// is actually reachable (captive portals, VPN issues, the API being down
// while wifi is fine, etc). This combines both: browser online/offline
// events as the fast signal, plus a periodic real GET /health request as
// the ground truth, and folds in sync-queue state so "Syncing" /
// "Sync Error" are real states, not decoration.

import { useEffect, useRef, useState } from 'react';
import { getApiHealthUrl } from '@/lib/api/client';
import { readLocalSessionMarker } from '@/lib/session/local-session-marker';
import { deriveConnectivityState, type ConnectivityState } from './connectivity-state';
import {
  conflictCount,
  permanentlyFailedCount,
  pendingCount,
  processQueue,
  QUEUE_CHANGED_EVENT,
  retryAllFailed,
  retryConflicts,
  succeededCount,
} from './sync-queue';

export type { ConnectivityState } from './connectivity-state';

const HEALTH_TIMEOUT_MS = 8_000;
const HEALTH_CHECK_INTERVAL_MS = 30_000;
const LAST_SYNC_KEY_PREFIX = 'pm.sync.lastSuccessfulAt.v1:';

export function lastSyncStorageKey(): string {
  return `${LAST_SYNC_KEY_PREFIX}${readLocalSessionMarker()?.identityKey ?? 'anonymous'}`;
}

function readPersistedLastSync(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(lastSyncStorageKey());
  } catch {
    return null;
  }
}

function persistLastSync(at: string) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(lastSyncStorageKey(), at);
  } catch {
    // storage unavailable — timestamp remains in memory for this session
  }
}

async function pingHealth(): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), HEALTH_TIMEOUT_MS);
  try {
    const res = await fetch(getApiHealthUrl(), {
      method: 'GET',
      signal: controller.signal,
      cache: 'no-store',
      // Health is public; omit cookies so a CSRF/session issue cannot mark the API "down".
      credentials: 'omit',
      mode: 'cors',
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export interface ConnectivityInfo {
  state: ConnectivityState;
  pendingSyncCount: number;
  permanentlyFailedCount: number;
  conflictSyncCount: number;
  succeededSyncCount: number;
  lastSyncedAt: string | null;
  lastSyncError: string | null;
  retrySync: () => void;
  retryFailed: () => void;
  retryConflicts: () => void;
}

export function useConnectivity(): ConnectivityInfo {
  const [browserOnline, setBrowserOnline] = useState(true);
  const [reachable, setReachable] = useState(true);
  const [pending, setPending] = useState(0);
  const [permanentlyFailed, setPermanentlyFailed] = useState(0);
  const [conflicts, setConflicts] = useState(0);
  const [succeeded, setSucceeded] = useState(0);
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(() => readPersistedLastSync());
  const [lastSyncError, setLastSyncError] = useState<string | null>(null);
  const mounted = useRef(true);
  const syncingRef = useRef(false);

  async function refreshCounts() {
    try {
      const [p, pf, cf, ok] = await Promise.all([
        pendingCount(),
        permanentlyFailedCount(),
        conflictCount(),
        succeededCount(),
      ]);
      if (mounted.current) {
        setPending(p);
        setPermanentlyFailed(pf);
        setConflicts(cf);
        setSucceeded(ok);
        setLastSyncedAt(readPersistedLastSync());
      }
    } catch {
      // storage unavailable — treat as zero rather than blocking the UI
    }
  }

  async function runSync() {
    if (syncingRef.current) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    syncingRef.current = true;
    setIsSyncing(true);
    try {
      const outcome = await processQueue();
      if (!mounted.current) return;
      if (outcome.failed > 0 || outcome.permanentlyFailed > 0 || outcome.conflicts > 0) {
        setLastSyncError(
          outcome.conflicts > 0
            ? `${outcome.conflicts} change(s) need review before they can be synchronized.`
            : outcome.permanentlyFailed > 0
              ? `${outcome.permanentlyFailed} change(s) could not be synchronized after several attempts.`
              : `${outcome.failed} change(s) could not be synchronized — will retry automatically.`
        );
      } else if (outcome.processed > 0) {
        const at = new Date().toISOString();
        setLastSyncError(null);
        setLastSyncedAt(at);
        persistLastSync(at);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('pm:sync-succeeded', { detail: { at, succeeded: outcome.succeeded } }));
        }
      }
    } finally {
      syncingRef.current = false;
      if (mounted.current) setIsSyncing(false);
      await refreshCounts();
    }
  }

  /** "Retry now": resurrects permanently-failed items back to pending, THEN runs the queue. */
  async function runRetryFailed() {
    await retryAllFailed();
    await runSync();
  }

  async function runRetryConflicts() {
    await retryConflicts();
    await runSync();
  }

  useEffect(() => {
    mounted.current = true;
    setBrowserOnline(navigator.onLine);
    void refreshCounts();

    const goOnline = () => {
      setBrowserOnline(true);
      pingHealth().then((ok) => {
        setReachable(ok);
        if (ok) void runSync();
      });
    };
    const goOffline = () => setBrowserOnline(false);
    const onQueueChanged = () => {
      void refreshCounts();
    };
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    window.addEventListener(QUEUE_CHANGED_EVENT, onQueueChanged);

    const healthInterval = setInterval(async () => {
      if (!navigator.onLine) return;
      const ok = await pingHealth();
      if (mounted.current) setReachable(ok);
      if (ok) void runSync();
    }, HEALTH_CHECK_INTERVAL_MS);

    pingHealth().then((ok) => {
      if (mounted.current) setReachable(ok);
      if (ok) void runSync();
    });

    return () => {
      mounted.current = false;
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
      window.removeEventListener(QUEUE_CHANGED_EVENT, onQueueChanged);
      clearInterval(healthInterval);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Whenever we regain real reachability, drain the queue automatically.
  useEffect(() => {
    if (browserOnline && reachable) void runSync();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [browserOnline, reachable]);

  const state = deriveConnectivityState({
    browserOnline,
    reachable,
    isSyncing,
    hasSyncError: Boolean(lastSyncError),
    permanentlyFailedCount: permanentlyFailed,
    conflictCount: conflicts,
  });

  return {
    state,
    pendingSyncCount: pending,
    permanentlyFailedCount: permanentlyFailed,
    conflictSyncCount: conflicts,
    succeededSyncCount: succeeded,
    lastSyncedAt,
    lastSyncError,
    retrySync: () => void runSync(),
    retryFailed: () => void runRetryFailed(),
    retryConflicts: () => void runRetryConflicts(),
  };
}
