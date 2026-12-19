'use client';

// src/features/auth/session-context.tsx
//
// Wraps GET /auth/me (session-authoritative). No password, cookie, or token
// is stored by application code. On identity change: wipe React Query cache,
// IndexedDB data cache, and sync-queue entries that belong to another user.

import { createContext, useContext, useEffect, useRef, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { authApi } from '@/lib/api/auth';
import { ApiError, setUnauthorizedHandler } from '@/lib/api/client';
import { registerSyncExecutors } from '@/lib/sync/register-executors';
import { cacheInvalidateAll } from '@/lib/storage/cache';
import { clearEntireQueue, clearQueueExceptIdentity } from '@/lib/sync/sync-queue';
import { clearShellPageCaches } from '@/lib/sync/shell-cache';
import {
  clearLocalSessionMarker,
  identityKeyFromUser,
  readLocalSessionMarker,
  writeLocalSessionMarker,
} from '@/lib/session/local-session-marker';
import type { CurrentUser, Role } from '@/types/api';

interface SessionContextValue {
  user: CurrentUser | undefined;
  isLoading: boolean;
  /** True only when the backend session was verified live. */
  isAuthenticated: boolean;
  /** True when the offline shell is rendering cached pages from a prior marker without live auth. */
  isOfflineUnverified: boolean;
  hasConnectionProblem: boolean;
  /** Non-sensitive marker left after a prior successful online login (for offline shell UX only). */
  offlineShellMarker: ReturnType<typeof readLocalSessionMarker>;
  refetch: () => void;
}

const SessionContext = createContext<SessionContextValue | null>(null);

const PUBLIC_PATHS = new Set(['/', '/login', '/privacy', '/terms', '/pay']);

function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.has(pathname);
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const previousUserId = useRef<string | null | undefined>(undefined);
  const activeUserRef = useRef<CurrentUser | undefined>(undefined);
  const offlineShellMarker = typeof window !== 'undefined' ? readLocalSessionMarker() : null;

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['session', 'me'],
    queryFn: () => authApi.me(),
    retry: false,
    staleTime: 60_000,
    throwOnError: false,
  });

  const hasConnectionProblem = Boolean(error) && !(error instanceof ApiError && error.status === 401);
  const isOfflineUnverified = !data && hasConnectionProblem && Boolean(offlineShellMarker);
  // Read-only offline shell identity derived from the non-sensitive marker.
  // It is NOT live authentication; the backend is still authoritative for every
  // request, and writes remain online-only except whitelisted queueable edits.
  const offlineUser: CurrentUser | undefined = isOfflineUnverified && offlineShellMarker
    ? {
        name: offlineShellMarker.name,
        email: offlineShellMarker.email,
        role: offlineShellMarker.role as Role,
        clientId: offlineShellMarker.clientId ?? '',
        estateIds: [],
        createdAt: offlineShellMarker.markedAt,
      }
    : undefined;
  const effectiveUser = data ?? offlineUser;
  activeUserRef.current = data;

  useEffect(() => {
    registerSyncExecutors();
  }, []);

  // Offline shell revalidation: once the device is online again, keep asking
  // /auth/me to confirm (or reject) the cached session. A 401 is handled by
  // the unauthorized handler below and clears all local caches.
  useEffect(() => {
    if (!isOfflineUnverified) return;
    const retry = () => void refetch();
    window.addEventListener('online', retry);
    const timer = window.setInterval(retry, 15_000);
    return () => {
      window.removeEventListener('online', retry);
      window.clearInterval(timer);
    };
  }, [isOfflineUnverified, refetch]);

  // Session expiry: any authenticated 401 (not just /auth/me) drops all
  // client-side state so prior-user financial data cannot remain on screen.
  useEffect(() => {
    setUnauthorizedHandler(() => {
      const hadSession = Boolean(activeUserRef.current) || Boolean(readLocalSessionMarker());
      if (!hadSession) return;
      activeUserRef.current = undefined;
      previousUserId.current = undefined;
      queryClient.clear();
      void cacheInvalidateAll();
      void clearEntireQueue();
      void clearShellPageCaches();
      clearLocalSessionMarker();
      const pathname = typeof window !== 'undefined' ? window.location.pathname : '/';
      if (!isPublicPath(pathname)) router.replace('/login');
    });
    return () => setUnauthorizedHandler(null);
  }, [queryClient, router]);

  // Identity change: clear all prior-user caches so User B never sees User A data.
  // A null/undefined previous identity is the initial anonymous load; it must not
  // clear queries that children just started for the first authenticated user.
  useEffect(() => {
    const currentUserId = data ? identityKeyFromUser(data) : null;
    if (typeof previousUserId.current === 'string' && previousUserId.current !== currentUserId) {
      queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== 'session' });
      void cacheInvalidateAll();
      void clearShellPageCaches();
      if (currentUserId) {
        void clearQueueExceptIdentity(currentUserId);
      } else {
        void clearEntireQueue();
        clearLocalSessionMarker();
      }
    }
    previousUserId.current = currentUserId;

    if (data) {
      writeLocalSessionMarker({
        identityKey: identityKeyFromUser(data),
        role: data.role,
        name: data.name,
        email: data.email,
        clientId: data.clientId ?? null,
        markedAt: new Date().toISOString(),
      });
    }
  }, [data, queryClient]);

  const value: SessionContextValue = {
    user: effectiveUser,
    isLoading,
    isAuthenticated: Boolean(data),
    isOfflineUnverified,
    hasConnectionProblem,
    offlineShellMarker,
    refetch: () => void refetch(),
  };

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession must be used within a SessionProvider');
  return ctx;
}

export function useInvalidateSession() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: ['session', 'me'] });
}
