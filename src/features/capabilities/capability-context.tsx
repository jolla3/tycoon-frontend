'use client';

// Shared capability provider (Tycoon V2 Batch 0).
//
// One source of truth for product entitlement UX: the existing /subscription
// endpoint. The backend owns the decision (`Client.isActive && Subscription.products`);
// the frontend never infers entitlement from plan, dates, connections or profiles.
// While unresolved or on error every product capability is false, so navigation
// hides product surfaces and direct routes fail closed. Backend requireProduct
// remains the security boundary.

import { createContext, useContext, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { subscriptionApi, type SubscriptionProduct } from '@/lib/api/subscription';
import { useSession } from '@/features/auth/session-context';
import { identityKeyFromUser } from '@/lib/session/local-session-marker';
import { deriveCapabilities, type CapabilityStatus } from './capability-state';

export type { CapabilityStatus } from './capability-state';

export interface CapabilityContextValue {
  status: CapabilityStatus;
  products: SubscriptionProduct[];
  isLoading: boolean;
  isError: boolean;
  canUseProduct: (product: SubscriptionProduct) => boolean;
  refetch: () => void;
}

const CapabilityContext = createContext<CapabilityContextValue | null>(null);

export function CapabilityProvider({ children }: { children: ReactNode }) {
  const { user } = useSession();
  const identity = user ? identityKeyFromUser(user) : 'anon';
  const query = useQuery({
    queryKey: ['subscription', identity],
    queryFn: () => subscriptionApi.get(),
    enabled: Boolean(user),
    retry: false,
    staleTime: 60_000,
  });

  const derived = deriveCapabilities({
    isLoading: Boolean(user) && query.isLoading,
    isError: Boolean(user) && query.isError,
    isSuccess: Boolean(user) && query.isSuccess,
    data: query.data,
  });

  const value: CapabilityContextValue = {
    status: derived.status,
    products: derived.products,
    isLoading: derived.status === 'loading',
    isError: derived.status === 'error',
    canUseProduct: (product) => derived.status === 'ready' && derived.products.includes(product),
    refetch: () => void query.refetch(),
  };

  return <CapabilityContext.Provider value={value}>{children}</CapabilityContext.Provider>;
}

export function useCapabilities(): CapabilityContextValue {
  const ctx = useContext(CapabilityContext);
  if (!ctx) throw new Error('useCapabilities must be used within a CapabilityProvider');
  return ctx;
}
