import { describe, expect, it } from 'vitest';
import { deriveCapabilities } from './capability-state';
import type { SubscriptionProduct, SubscriptionView } from '@/lib/api/subscription';

function view(products: unknown): SubscriptionView {
  return {
    subscription: {
      id: 's1',
      clientId: 'c1',
      plan: 'pro',
      status: 'active',
      products: products as SubscriptionProduct[],
    },
    plans: [],
  };
}

describe('deriveCapabilities', () => {
  it('is loading while unresolved and never enables products', () => {
    expect(deriveCapabilities({ isLoading: true, isError: false, isSuccess: false, data: undefined }))
      .toEqual({ status: 'loading', products: [] });
  });

  it('fails closed on error or missing data', () => {
    expect(deriveCapabilities({ isLoading: false, isError: true, isSuccess: false, data: undefined }))
      .toEqual({ status: 'error', products: [] });
    expect(deriveCapabilities({ isLoading: false, isError: false, isSuccess: true, data: undefined }))
      .toEqual({ status: 'error', products: [] });
  });

  it('uses Subscription.products only, not plan or status', () => {
    expect(deriveCapabilities({ isLoading: false, isError: false, isSuccess: true, data: view(['MPESA']) }))
      .toEqual({ status: 'ready', products: ['MPESA'] });
  });

  it('treats a missing subscription or non-array products as no products', () => {
    expect(deriveCapabilities({
      isLoading: false,
      isError: false,
      isSuccess: true,
      data: { subscription: null, plans: [] },
    })).toEqual({ status: 'ready', products: [] });
    expect(deriveCapabilities({ isLoading: false, isError: false, isSuccess: true, data: view('BANKING') }))
      .toEqual({ status: 'ready', products: [] });
  });
});
