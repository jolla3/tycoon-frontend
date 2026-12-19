'use client';

import { useEffect, useState } from 'react';
import { Box, Stack } from '@mui/material';
import { DashboardHero } from './components/dashboard-hero';
import { DashboardKpis } from './components/dashboard-kpis';
import { DashboardInsights } from './components/dashboard-insights';
import { DashboardCharts } from './components/dashboard-charts';
import { DashboardOperations } from './components/dashboard-operations';
import { DashboardActivity } from './components/dashboard-activity';
import { reportsApi, type PortfolioDashboard } from '@/lib/api/reports';
import { usePeriod } from '@/features/dashboard/period-context';
import { useSession } from '@/features/auth/session-context';
import { useVisibleEstates } from '@/features/estates/use-visible-estates';
import { useCapabilities } from '@/features/capabilities/capability-context';
import { useCachedQuery } from '@/hooks/use-cached-query';
import { CardSkeleton } from '@/components/feedback/card-skeleton';
import { ErrorState } from '@/components/feedback/error-state';
import { FreshnessBadge } from '@/components/data-display/freshness-badge';
import { readListScopeEstate, setListScopeEstate } from '@/lib/navigation/workspace';

export default function DashboardPage() {
  const { period } = usePeriod();
  const { user } = useSession();
  const { canUseProduct } = useCapabilities();
  const { estates } = useVisibleEstates();
  const identity = user ? `${user.clientId}:${user.email}` : 'anon';
  const [estateScope, setEstateScope] = useState<string | null>(null);
  const [scopeReady, setScopeReady] = useState(false);

  useEffect(() => {
    setEstateScope(readListScopeEstate());
    setScopeReady(true);
  }, []);

  useEffect(() => {
    if (!estates || !estateScope) return;
    if (!estates.some((estate) => String(estate._id) === estateScope)) {
      setListScopeEstate(null);
      setEstateScope(null);
    }
  }, [estates, estateScope]);

  const onChangeEstate = (estateId: string | null) => {
    setEstateScope(estateId);
    setListScopeEstate(estateId);
  };

  const { data, freshness, cachedAt, isLoading, error } = useCachedQuery(
    `${identity}:reports:dashboard:${period.period}:${estateScope ?? 'all'}`,
    ['reports', 'dashboard', identity, period.period, estateScope],
    () => reportsApi.dashboard(period.period, estateScope ?? undefined),
    { enabled: scopeReady }
  );

  return (
    <Stack spacing={2}>
      <DashboardHero
        user={user}
        estates={estates ?? []}
        estateId={estateScope}
        onEstateChange={onChangeEstate}
        generatedAt={data?.generatedAt ?? null}
      />

      {freshness !== 'live' && data ? (
        <Box>
          <FreshnessBadge freshness={freshness} cachedAt={cachedAt} />
        </Box>
      ) : null}

      {error && !data ? (
        <ErrorState error={error} />
      ) : null}

      {isLoading && !data ? (
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(4, minmax(0, 1fr))' },
            gap: 2,
          }}
        >
          {Array.from({ length: 8 }).map((_, index) => (
            <CardSkeleton key={index} />
          ))}
        </Box>
      ) : null}

      {data ? <DashboardBody data={data} canUseProduct={canUseProduct} /> : null}
    </Stack>
  );
}

function DashboardBody({
  data,
  canUseProduct,
}: {
  data: PortfolioDashboard;
  canUseProduct: ReturnType<typeof useCapabilities>['canUseProduct'];
}) {
  return (
    <Stack spacing={3}>
      <DashboardKpis data={data} />
      <DashboardInsights insights={data.insights} canUseProduct={canUseProduct} />
      <DashboardCharts data={data} />
      <DashboardOperations data={data} />
      <DashboardActivity activity={data.recentActivity} />
    </Stack>
  );
}
