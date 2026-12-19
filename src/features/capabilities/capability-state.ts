// Pure product-capability derivation. Unknown/loading/error is never enabled.
import type { SubscriptionProduct, SubscriptionView } from '@/lib/api/subscription';

export type CapabilityStatus = 'loading' | 'ready' | 'error';

export interface CapabilityDerivation {
  status: CapabilityStatus;
  products: SubscriptionProduct[];
}

export function deriveCapabilities(input: {
  isLoading: boolean;
  isError: boolean;
  isSuccess: boolean;
  data: SubscriptionView | undefined;
}): CapabilityDerivation {
  if (input.isLoading && !input.data) return { status: 'loading', products: [] };
  if (input.isError || !input.isSuccess || !input.data) return { status: 'error', products: [] };
  const products = input.data.subscription?.products;
  if (!Array.isArray(products)) return { status: 'ready', products: [] };
  return { status: 'ready', products: [...products] };
}
