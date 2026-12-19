'use client';

import { BankingSetupPanel } from '@/features/banking/banking-setup-panel';
import { ProductRouteGate } from '@/components/feedback/product-route-gate';
import { BankingOperationsCard } from '@/features/reports/operations-dashboard';

export default function BankingPage() {
  return (
    <ProductRouteGate product="BANKING" title="Banking" description="Bank connections, accounts and operational summary">
      <BankingSetupPanel headerSlot={<BankingOperationsCard />} />
    </ProductRouteGate>
  );
}
