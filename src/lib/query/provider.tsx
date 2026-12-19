'use client';

// src/lib/query/provider.tsx
//
// One QueryClient for the whole app. Financial mutations
// (payment assignment, bank connect/sync) must set `retry: false` at the
// call site — we do NOT enable aggressive automatic retries globally,
// since retrying a financial POST blindly could double-submit.

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useState, type ReactNode } from 'react';
import { ApiError } from '@/lib/api/client';
import { bindSyncQueryClient, registerSyncExecutors } from '@/lib/sync/register-executors';

export function AppQueryProvider({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            refetchOnWindowFocus: false,
            retry: (failureCount, error) => {
              if (error instanceof ApiError && error.status >= 400 && error.status < 500) {
                return false;
              }
              return failureCount < 2;
            },
          },
          mutations: {
            retry: false,
          },
        },
      })
  );

  useEffect(() => {
    bindSyncQueryClient(client);
    registerSyncExecutors();
    return () => bindSyncQueryClient(null);
  }, [client]);

  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
