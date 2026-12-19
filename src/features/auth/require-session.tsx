'use client';

// src/features/auth/require-session.tsx
//
// Client-side redirect for UX only. The real boundary is the backend's
// `authenticate` middleware — every API call still fails with 401 if the
// session cookie is missing/expired, regardless of what this component does.
//
// Distinguishes two very different situations that both used to redirect
// to /login identically: genuinely not authenticated (401) vs. the app
// couldn't even reach the backend to find out (network/CORS/server error).
// Silently sending someone to a login form when the real problem is "the
// server is unreachable" is misleading — they'll just fail to log in too.

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Box, CircularProgress, Typography, Button, Alert } from '@mui/material';
import { useSession } from './session-context';
import { ServerUnavailable } from '@/components/feedback/server-unavailable';
import { permissions } from '@/lib/permissions/permissions';

export function RequireSession({ children }: { children: React.ReactNode }) {
  const { user, isAuthenticated, isLoading, hasConnectionProblem, offlineShellMarker, refetch } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (!isLoading && !isAuthenticated && !hasConnectionProblem) router.replace('/login');
  }, [isLoading, isAuthenticated, hasConnectionProblem, router]);

  // SUPER_ADMIN should use the platform area, not the landlord shell.
  useEffect(() => {
    if (user && permissions.canAccessPlatform(user.role)) {
      router.replace('/platform');
    }
  }, [user, router]);

  if (isLoading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '100vh' }}>
        <CircularProgress size={28} />
      </Box>
    );
  }

  // Offline with a prior session marker: render the app shell read-only so
  // previously loaded pages can show clearly-labelled cached data. Live auth
  // is NOT claimed — AppShell shows an unverified-session banner, every write
  // still requires connectivity, and /auth/me is retried for revalidation.
  if (hasConnectionProblem && offlineShellMarker) {
    return <>{children}</>;
  }

  if (hasConnectionProblem) {
    return <ServerUnavailable variant="network" onRetry={refetch} />;
  }

  if (!isAuthenticated) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '100vh' }}>
        <CircularProgress size={28} />
      </Box>
    );
  }

  return <>{children}</>;
}
