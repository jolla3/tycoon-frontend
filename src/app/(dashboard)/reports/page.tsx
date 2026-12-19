'use client';

import { useCallback, useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Box, Chip, MenuItem, Stack, Tab, Tabs, TextField } from '@mui/material';
import { Lock } from 'lucide-react';
import { PageHeader } from '@/components/layout/page-header';
import { PeriodSelector } from '@/components/ui/period-selector';
import { FreshnessBadge } from '@/components/data-display/freshness-badge';
import {
  reportsApi,
  type BankingOperationalReport,
  type ManagementReport,
  type MpesaOperationalReport,
  type PaymentReportRow,
  type UtilitiesReport,
} from '@/lib/api/reports';
import type { SmsReport } from '@/types/api';
import { usePeriod } from '@/features/dashboard/period-context';
import { useSession } from '@/features/auth/session-context';
import { identityKeyFromUser } from '@/lib/session/local-session-marker';
import { useCapabilities } from '@/features/capabilities/capability-context';
import { useVisibleEstates } from '@/features/estates/use-visible-estates';
import { useCachedQuery } from '@/hooks/use-cached-query';
import { readListScopeEstate, setListScopeEstate } from '@/lib/navigation/workspace';
import {
  operationsEntitlements,
  reportTabsFor,
  resolveReportTab,
  utilitySections,
  type ReportTabId,
} from '@/features/reports/reports-v2';
import { OverviewTab } from '@/features/reports/tabs/overview-tab';
import { FinancialTab } from '@/features/reports/tabs/financial-tab';
import { ArrearsTab } from '@/features/reports/tabs/arrears-tab';
import { OccupancyTab } from '@/features/reports/tabs/occupancy-tab';
import { UtilitiesTab } from '@/features/reports/tabs/utilities-tab';
import { BankingTab } from '@/features/reports/tabs/banking-tab';
import { MpesaTab } from '@/features/reports/tabs/mpesa-tab';
import { SmsTab } from '@/features/reports/tabs/sms-tab';
import { ExportsTab } from '@/features/reports/tabs/exports-tab';

export default function ReportsPage() {
  const { period } = usePeriod();
  const { user } = useSession();
  const identity = user ? identityKeyFromUser(user) : 'anon';
  const { canUseProduct, status: capabilityStatus } = useCapabilities();
  const { estates } = useVisibleEstates();
  const capabilitiesReady = capabilityStatus === 'ready';

  const [estateScope, setEstateScope] = useState<string | null>(null);
  const [scopeReady, setScopeReady] = useState(false);
  const [tab, setTabState] = useState<ReportTabId>('overview');

  useEffect(() => {
    setEstateScope(readListScopeEstate());
    setScopeReady(true);
    const applyHash = () => {
      const resolved = resolveReportTab(window.location.hash);
      if (resolved) setTabState(resolved);
    };
    applyHash();
    window.addEventListener('hashchange', applyHash);
    return () => window.removeEventListener('hashchange', applyHash);
  }, []);

  useEffect(() => {
    if (!estates || !estateScope) return;
    if (!estates.some((estate) => String(estate._id) === estateScope)) {
      setListScopeEstate(null);
      setEstateScope(null);
    }
  }, [estates, estateScope]);

  const selectTab = useCallback((next: ReportTabId) => {
    setTabState(next);
    if (typeof window !== 'undefined') {
      const nextHash = `#${next}`;
      if (window.location.hash !== nextHash) {
        window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${nextHash}`);
      }
    }
  }, []);

  const changeEstate = (value: string) => {
    const next = value || null;
    setEstateScope(next);
    setListScopeEstate(next);
  };

  const tabs = reportTabsFor(canUseProduct);
  const { banking: bankingEnabled, mpesa: mpesaEnabled } = operationsEntitlements(canUseProduct);
  const estateParam = estateScope ?? undefined;
  const month = period.period;
  const scopeLabel = estateScope
    ? (estates?.find((e) => String(e._id) === estateScope)?.name ?? 'Selected estate')
    : 'All accessible estates';

  // Canonical management report drives Overview, Financial, Arrears and Occupancy.
  const report = useCachedQuery(
    `${identity}:reports:management:${month}:${estateScope ?? 'all'}`,
    ['reports', 'management', identity, month, estateScope],
    () => reportsApi.management(month, estateParam),
    { enabled: scopeReady }
  );
  const data = report.data as ManagementReport | undefined;

  const utilitiesQuery = useQuery({
    queryKey: ['reports', 'utilities', identity, month, estateScope],
    queryFn: () => reportsApi.utilities(month, estateParam),
    enabled: scopeReady,
    retry: false,
  });
  const utilitiesData: UtilitiesReport | undefined = utilitiesQuery.data;

  const smsQuery = useQuery({
    queryKey: ['reports', 'sms', identity, month, estateScope],
    queryFn: () => reportsApi.sms(month, estateParam),
    enabled: scopeReady,
    retry: false,
  });
  const smsData: SmsReport | undefined = smsQuery.data;

  // Payment records are only needed by Financial and Exports.
  const paymentsQuery = useQuery({
    queryKey: ['reports', 'payments', identity, month, estateScope],
    queryFn: () => reportsApi.payments({ period: month, estateId: estateParam, limit: 100 }),
    enabled: scopeReady && (tab === 'financial' || tab === 'exports'),
    retry: false,
  });
  const paymentsData: PaymentReportRow[] | undefined = paymentsQuery.data;

  // Product-gated operational endpoints are only requested once entitlements are
  // resolved, enabled, and the gated tab (or Exports) is open.
  const mpesaQuery = useQuery({
    queryKey: ['reports', 'mpesa', identity, month, estateScope],
    queryFn: () => reportsApi.mpesa(month, estateParam),
    enabled: capabilitiesReady && mpesaEnabled && scopeReady && (tab === 'mpesa' || tab === 'exports'),
    retry: false,
  });
  const bankingQuery = useQuery({
    queryKey: ['reports', 'banking', identity, month, estateScope],
    queryFn: () => reportsApi.banking(month, estateParam),
    enabled: capabilitiesReady && bankingEnabled && scopeReady && (tab === 'banking' || tab === 'exports'),
    retry: false,
  });
  const mpesaData: MpesaOperationalReport | undefined = mpesaQuery.data;
  const bankingData: BankingOperationalReport | undefined = bankingQuery.data;
  const utilitySectionsData = utilitySections(utilitiesData);

  return (
    <>
      <PageHeader
        title="Reports"
        description={`Decision-ready reporting for ${period.label}. Every figure is computed by the authoritative reporting service for the selected estate scope and reporting month (${month}); unavailable or unentitled data is explained rather than shown as zero.`}
        actions={
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.25} alignItems={{ sm: 'flex-start' }}>
            <TextField
              select
              size="small"
              label="Estate scope"
              value={estateScope ?? ''}
              onChange={(event) => changeEstate(String(event.target.value))}
              sx={{ minWidth: 210, bgcolor: 'background.paper' }}
              SelectProps={{ MenuProps: { PaperProps: { sx: { maxHeight: 320 } } } }}
            >
              <MenuItem value="">All accessible estates</MenuItem>
              {(estates ?? []).map((estate) => (
                <MenuItem key={String(estate._id)} value={String(estate._id)}>
                  {estate.name}
                </MenuItem>
              ))}
            </TextField>
            <Box sx={{ bgcolor: 'background.paper', borderRadius: 1.5 }}>
              <PeriodSelector />
            </Box>
          </Stack>
        }
      />

      <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap sx={{ mb: 1.5 }}>
        <Chip size="small" label={`Reporting month: ${month}`} variant="outlined" />
        <Chip
          size="small"
          label={estateScope ? `Estate: ${estates?.find((e) => String(e._id) === estateScope)?.name ?? estateScope}` : 'Scope: all accessible estates'}
          variant="outlined"
        />
        {report.freshness !== 'live' && data ? <FreshnessBadge freshness={report.freshness} cachedAt={report.cachedAt} /> : null}
      </Stack>

      <Tabs
        value={tab}
        onChange={(_, value: ReportTabId) => selectTab(value)}
        sx={{ mb: 2.5, borderBottom: '1px solid', borderColor: 'divider' }}
        variant="scrollable"
        scrollButtons="auto"
        allowScrollButtonsMobile
        aria-label="Report sections"
      >
        {tabs.map((t) => (
          <Tab
            key={t.id}
            value={t.id}
            id={`report-tab-${t.id}`}
            aria-controls={`report-panel-${t.id}`}
            aria-label={t.locked ? `${t.label} (subscription required)` : t.label}
            label={t.label}
            icon={t.locked ? <Lock size={13} aria-hidden="true" /> : undefined}
            iconPosition="start"
            sx={{ minHeight: 44, textTransform: 'none', fontWeight: 600 }}
          />
        ))}
      </Tabs>

      <Box role="tabpanel" id={`report-panel-${tab}`} aria-labelledby={`report-tab-${tab}`}>
        {tab === 'overview' ? (
          <OverviewTab
            data={data}
            loading={report.isLoading}
            error={report.error}
            canUseProduct={canUseProduct}
            utilitySectionsData={utilitySectionsData}
            onNavigate={selectTab}
          />
        ) : null}

        {tab === 'financial' ? (
          <FinancialTab
            data={data}
            loading={report.isLoading}
            error={report.error}
            payments={paymentsData}
            paymentsLoading={paymentsQuery.isLoading}
            paymentsError={paymentsQuery.error}
            scopeLabel={scopeLabel}
          />
        ) : null}

        {tab === 'arrears' ? (
          <ArrearsTab data={data} loading={report.isLoading} error={report.error} />
        ) : null}

        {tab === 'occupancy' ? (
          <OccupancyTab data={data} loading={report.isLoading} error={report.error} />
        ) : null}

        {tab === 'utilities' ? (
          <UtilitiesTab
            data={utilitiesData}
            loading={utilitiesQuery.isLoading}
            error={utilitiesQuery.error}
            period={month}
            scopeLabel={scopeLabel}
          />
        ) : null}

        {tab === 'banking' ? (
          <BankingTab
            enabled={bankingEnabled}
            capabilitiesReady={capabilitiesReady}
            capabilityStatus={capabilityStatus}
            data={bankingData}
            loading={bankingQuery.isLoading}
            error={bankingQuery.error}
            period={month}
            scopeLabel={scopeLabel}
          />
        ) : null}

        {tab === 'mpesa' ? (
          <MpesaTab
            enabled={mpesaEnabled}
            capabilitiesReady={capabilitiesReady}
            capabilityStatus={capabilityStatus}
            data={mpesaData}
            loading={mpesaQuery.isLoading}
            error={mpesaQuery.error}
            period={month}
            scopeLabel={scopeLabel}
          />
        ) : null}

        {tab === 'sms' ? (
          <SmsTab data={smsData} loading={smsQuery.isLoading} error={smsQuery.error} period={month} scopeLabel={scopeLabel} />
        ) : null}

        {tab === 'exports' ? (
          <ExportsTab
            period={month}
            scopeLabel={scopeLabel}
            management={data}
            managementLoading={report.isLoading}
            utilities={utilitiesData}
            utilitiesLoading={utilitiesQuery.isLoading}
            sms={smsData}
            smsLoading={smsQuery.isLoading}
            payments={paymentsData}
            paymentsLoading={paymentsQuery.isLoading}
            paymentsError={paymentsQuery.error}
            mpesa={mpesaData}
            mpesaLoading={mpesaQuery.isLoading}
            mpesaEnabled={mpesaEnabled}
            banking={bankingData}
            bankingLoading={bankingQuery.isLoading}
            bankingEnabled={bankingEnabled}
            capabilitiesReady={capabilitiesReady}
          />
        ) : null}
      </Box>
    </>
  );
}
