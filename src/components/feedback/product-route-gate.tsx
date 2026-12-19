'use client';

// Direct-route product gate. Hides product surfaces while entitlement is
// unresolved or unknown and renders the blocked state when the backend
// entitlement source says the product is not assigned. The backend remains
// authoritative and still answers 403 PRODUCT_NOT_ENTITLED on every call.

import type { ReactNode } from 'react';
import { Alert, Card, Skeleton } from '@mui/material';
import { useCapabilities } from '@/features/capabilities/capability-context';
import { ProductEntitlementBlocked } from './product-entitlement-blocked';
import type { SubscriptionProduct } from '@/lib/api/subscription';
import { PageHeader } from '@/components/layout/page-header';

export function ProductRouteGate({
  product,
  title,
  description,
  children,
}: {
  product: SubscriptionProduct;
  title: string;
  description?: string;
  children: ReactNode;
}) {
  const { status, canUseProduct } = useCapabilities();

  if (status === 'loading') {
    return (
      <>
        <PageHeader title={title} description={description} />
        <Card sx={{ p: 2 }} aria-busy="true">
          <Skeleton variant="text" width="40%" />
          <Skeleton variant="rounded" height={96} sx={{ mt: 1 }} />
        </Card>
      </>
    );
  }

  if (status === 'error') {
    return (
      <>
        <PageHeader title={title} description={description} />
        <Alert severity="error" role="alert">
          Could not verify product access for this organisation. Try again before using this screen.
        </Alert>
      </>
    );
  }

  if (!canUseProduct(product)) {
    return (
      <>
        <PageHeader title={title} description={description} />
        <ProductEntitlementBlocked error={null} fallbackProduct={product} />
      </>
    );
  }

  return <>{children}</>;
}
