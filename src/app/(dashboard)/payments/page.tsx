'use client';

// Money In workspace. Receipts are canonical gross receipts from
// GET /payments; allocations, new tenant credit, charges billed in the
// selected period and outstanding balances remain visually and
// semantically separate. All totals are backend-computed for the active
// filters and period.

import { useEffect, useReducer, useRef, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Card, Pagination, Box, Typography, Button, Dialog, DialogTitle, DialogContent, DialogActions,
  Stack, TextField, Select, MenuItem, Alert, Autocomplete, useMediaQuery, useTheme, Divider, Tabs, Tab,
  InputAdornment,
} from '@mui/material';
import { AlertTriangle, Plus, Receipt, Search } from 'lucide-react';
import { PageHeader } from '@/components/layout/page-header';
import { DataTable, type DataTableColumn } from '@/components/data-display/data-table';
import { FreshnessBadge } from '@/components/data-display/freshness-badge';
import { KpiCard } from '@/components/data-display/kpi-card';
import { PeriodSelector } from '@/components/ui/period-selector';
import { usePeriod } from '@/features/dashboard/period-context';
import { paymentsApi, type MoneyInAllocationFilter, type MoneyInReconciliationFilter, type MoneyInSort, type PaymentBreakdownRow, type PaymentListSummary, type TenderMethod } from '@/lib/api/payments';
import {
  buildMoneyInQuery, hasActiveMoneyInFilters, resolveMoneyInSource, visibleMoneyInSources,
  type MoneyInSource,
} from '@/features/payments/money-in';
import {
  buildManualPaymentInput, formatTenantBalance, initialRecordPaymentSelection, nairobiToday,
  newManualPaymentIdempotencyKey, recordPaymentSelectionReducer, tenantListQueryForEstate, TENDER_METHODS,
} from '@/features/payments/manual-payment';
import { tenantsApi } from '@/lib/api/tenants';
import { formatCents } from '@/lib/formatting/currency';
import { PaymentStatusChip, PaymentOriginChip } from '@/components/data-display/status-chip';
import { useVisibleEstates } from '@/features/estates/use-visible-estates';
import { estateKeys } from '@/lib/query/keys';
import { dateFormat } from '@/lib/dates/period';
import { useCachedQuery } from '@/hooks/use-cached-query';
import { useSession } from '@/features/auth/session-context';
import { identityKeyFromUser } from '@/lib/session/local-session-marker';
import { permissions } from '@/lib/permissions/permissions';
import { useConnectivity } from '@/lib/sync/connectivity';
import { useCapabilities } from '@/features/capabilities/capability-context';
import { ApiError } from '@/lib/api/client';
import { consumeListScopeTenant, readListScopeEstate, setListScopeEstate } from '@/lib/navigation/workspace';
import { WorkspaceCard } from '@/features/workspaces/workspace-ui';
import type { Payment } from '@/types/api';

const SOURCE_COPY: Record<MoneyInSource, string> = {
  ALL: 'Canonical receipts across every source available to this client. Each receipt appears once; credit applications are detail only and are not new money.',
  MANUAL: 'Receipts recorded manually by an operator (cash, cheque, bank transfer or other tender).',
  MPESA: 'Receipts posted from verified M-PESA evidence. Unallocated receipts and tenant submissions stay in the evidence queues and are not money in.',
  BANK: 'Receipts posted from matched bank transactions. Unmatched transactions stay in the review queue and are not money in.',
};

const SORT_OPTIONS: Array<{ value: MoneyInSort; label: string }> = [
  { value: 'NEWEST', label: 'Newest first' },
  { value: 'OLDEST', label: 'Oldest first' },
  { value: 'AMOUNT_DESC', label: 'Amount high to low' },
  { value: 'AMOUNT_ASC', label: 'Amount low to high' },
];

const ALLOCATION_OPTIONS: Array<{ value: MoneyInAllocationFilter; label: string }> = [
  { value: 'ALL', label: 'All allocation states' },
  { value: 'ALLOCATED', label: 'Fully allocated' },
  { value: 'PARTIAL', label: 'Partially allocated' },
  { value: 'UNALLOCATED', label: 'Unallocated (credit)' },
  { value: 'UNKNOWN', label: 'Allocation unknown' },
];

const RECONCILIATION_OPTIONS: Array<{ value: MoneyInReconciliationFilter; label: string }> = [
  { value: 'ALL', label: 'All reconciliation' },
  { value: 'VERIFIED', label: 'Verified reconciliation' },
  { value: 'EXCEPTIONS', label: 'Exceptions only' },
];

const ALLOCATION_LABELS: Record<string, string> = {
  ALLOCATED: 'Fully allocated',
  PARTIAL: 'Partially allocated',
  UNALLOCATED: 'Unallocated (new credit)',
  UNKNOWN: 'Allocation unknown',
  ALL: 'All',
};

const SOURCE_LABELS: Record<string, string> = {
  MANUAL: 'Manual entry',
  MPESA: 'M-PESA',
  BANK: 'Bank',
};

export default function PaymentsPage() {
  const { user } = useSession();
  const identity = user ? identityKeyFromUser(user) : 'anon';
  const canManage = user ? permissions.canManageHouses(user.role) : false;
  const canManageSubmissions = user ? permissions.canManageTenants(user.role) : false;
  const { canUseProduct, status: capabilityStatus } = useCapabilities();
  const hasBanking = canUseProduct('BANKING');
  const hasMpesa = canUseProduct('MPESA');
  const { period } = usePeriod();
  const [page, setPage] = useState(1);
  const [source, setSource] = useState<MoneyInSource>('ALL');
  const [recordOpen, setRecordOpen] = useState(false);
  const [recordPresetTenantId, setRecordPresetTenantId] = useState<string | null>(null);
  const autoOpenedRecordRef = useRef(false);
  const [selectedPayment, setSelectedPayment] = useState<Payment | null>(null);
  const [pageNotice, setPageNotice] = useState<string | null>(null);
  const [estateScope, setEstateScope] = useState<string | null>(null);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<MoneyInSort>('NEWEST');
  const [allocation, setAllocation] = useState<MoneyInAllocationFilter>('ALL');
  const [reconciliation, setReconciliation] = useState<MoneyInReconciliationFilter>('ALL');
  const [tenderMethod, setTenderMethod] = useState<TenderMethod | ''>('');
  const { estates } = useVisibleEstates();
  const queryClient = useQueryClient();

  const visibleSources = visibleMoneyInSources(hasBanking, hasMpesa);
  const activeSource = resolveMoneyInSource(source, hasBanking, hasMpesa);

  useEffect(() => {
    setEstateScope(readListScopeEstate());
    const presetTenant = consumeListScopeTenant();
    if (presetTenant) setRecordPresetTenantId(presetTenant);
  }, []);

  useEffect(() => {
    if (recordPresetTenantId && canManage && !autoOpenedRecordRef.current) {
      autoOpenedRecordRef.current = true;
      setRecordOpen(true);
    }
  }, [recordPresetTenantId, canManage]);

  // Debounce free-text search so each keystroke does not hit the read model.
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const { data, isLoading, error, freshness, cachedAt } = useCachedQuery(
    `${identity}:payments:money-in:${page}:${estateScope ?? 'all'}:${activeSource}:${search}:${sort}:${allocation}:${reconciliation}:${tenderMethod || 'all'}:${period.startDate}:${period.endDate}:${period.period}`,
    [...estateKeys.payments(estateScope || undefined, {
      identity, page, origin: activeSource, search, sort, allocation, reconciliation,
      tenderMethod: tenderMethod || undefined, period: period.period,
      startDate: period.startDate, endDate: period.endDate,
    })],
    () => paymentsApi.list(buildMoneyInQuery({
      page,
      estateId: estateScope,
      source: activeSource,
      search,
      sort,
      allocation,
      reconciliation,
      tenderMethod,
      period: period.period,
      startDate: period.startDate,
      endDate: period.endDate,
    }))
  );

  const summary: PaymentListSummary | undefined = data?.summary;
  const breakdowns = data?.breakdowns;
  const charges = summary?.charges;
  const filtersActive = hasActiveMoneyInFilters({
    source: activeSource, search: searchInput, sort, allocation, reconciliation, tenderMethod,
  });

  const resetFilters = () => {
    setSource('ALL');
    setSearchInput('');
    setSearch('');
    setSort('NEWEST');
    setAllocation('ALL');
    setReconciliation('ALL');
    setTenderMethod('');
    setPage(1);
  };

  const gone = <span style={{ opacity: 0.6 }}>Unknown</span>;
  const columns: DataTableColumn<Payment>[] = [
    { key: 'date', header: 'Date', render: (p) => dateFormat(p.paymentDate, 'DD MMM YYYY') },
    { key: 'reference', header: 'Receipt / reference', render: (p) => p.paymentReference || 'No reference' },
    { key: 'tenant', header: 'Tenant', render: (p) => p.tenantName ?? (p.tenantId ? gone : '—') },
    { key: 'house', header: 'House', render: (p) => p.houseNumber ?? (p.houseId ? gone : '—') },
    { key: 'origin', header: 'Source', render: (p) => <PaymentOriginChip origin={p.origin} /> },
    { key: 'tender', header: 'Tender', render: (p) => p.tenderMethod || '—' },
    { key: 'status', header: 'Status', render: (p) => <PaymentStatusChip status={p.status} /> },
    {
      key: 'amount',
      header: 'Gross received',
      align: 'right',
      render: (p) => (
        <span style={p.status === 'REVERSED' ? { textDecoration: 'line-through', opacity: 0.6 } : undefined}>
          {formatCents(p.grossReceivedCents ?? p.amountCents)}
          {p.isMoneyReceived === false ? ' (credit applied)' : ''}
        </span>
      ),
    },
    {
      key: 'applied',
      header: 'Applied to rent',
      align: 'right',
      render: (p) => p.receiptAppliedCents == null ? 'Not available' : formatCents(p.receiptAppliedCents),
    },
    {
      key: 'credit',
      header: 'New credit',
      align: 'right',
      render: (p) => p.newCreditCents == null ? 'Not available' : formatCents(p.newCreditCents),
    },
    {
      key: 'details',
      header: 'Details',
      render: (p) => <Button size="small" variant="text" onClick={() => setSelectedPayment(p)}>View</Button>,
    },
  ];

  return (
    <>
      <PageHeader
        title="Money In"
        description="Canonical gross receipts, charge allocations and outstanding balances for the selected period. Each receipt appears once; credit applications are not new money."
        actions={
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
            <Select
              size="small"
              displayEmpty
              value={estateScope ?? ''}
              onChange={(e) => {
                const v = e.target.value || null;
                setListScopeEstate(v);
                setEstateScope(v);
                setPage(1);
              }}
              inputProps={{ 'aria-label': 'Filter Money In by estate' }}
              sx={{ minWidth: 170 }}
            >
              <MenuItem value="">All estates</MenuItem>
              {estates?.map((e) => (
                <MenuItem key={e._id} value={e._id}>{e.name}</MenuItem>
              ))}
            </Select>
            {canManage ? (
              <Button
                variant="contained"
                startIcon={<Plus size={16} />}
                onClick={() => {
                  setRecordPresetTenantId(null);
                  autoOpenedRecordRef.current = false;
                  setRecordOpen(true);
                }}
              >
                Record payment
              </Button>
            ) : null}
          </Stack>
        }
      />

      {freshness !== 'live' ? (
        <Box sx={{ mb: 1.5 }}>
          <FreshnessBadge freshness={freshness} cachedAt={cachedAt} />
        </Box>
      ) : null}
      {capabilityStatus !== 'ready' ? (
        <Alert severity={capabilityStatus === 'error' ? 'warning' : 'info'} sx={{ mb: 1.5 }}>
          {capabilityStatus === 'error'
            ? 'Banking and M-PESA access could not be verified, so those source tabs are hidden. The backend remains authoritative for any receipt returned.'
            : 'Checking Banking and M-PESA access; source tabs appear after entitlement is confirmed.'}
        </Alert>
      ) : null}

      <Card sx={{ mb: 2 }}>
        <Tabs
          value={activeSource}
          onChange={(_, value: MoneyInSource) => { setSource(value); setPage(1); }}
          variant="scrollable"
          aria-label="Money In source"
          sx={{ borderBottom: '1px solid', borderColor: 'divider' }}
        >
          {visibleSources.map((s) => (
            <Tab key={s} value={s} label={s === 'ALL' ? 'All receipts' : s === 'MPESA' ? 'M-PESA' : s === 'BANK' ? 'Bank' : 'Manual'} />
          ))}
        </Tabs>
        <Box sx={{ p: 2 }}>
          <Typography variant="body2" color="text.secondary">{SOURCE_COPY[activeSource]}</Typography>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} alignItems={{ sm: 'center' }} sx={{ mt: 1.5 }} flexWrap="wrap" useFlexGap>
            {data ? (
              <Typography variant="caption" color="text.secondary">
                {data.pagination.total} receipt{data.pagination.total === 1 ? '' : 's'} match the active filters for {period.label}.
              </Typography>
            ) : null}
            {activeSource === 'BANK' ? (
              <Button component={Link} href="/transactions/unmatched" size="small" variant="outlined">
                Open unmatched bank queue
              </Button>
            ) : null}
            {activeSource === 'MPESA' && canManageSubmissions ? (
              <Button component={Link} href="/payments/mpesa-submissions" size="small" variant="outlined">
                Open M-PESA submissions
              </Button>
            ) : null}
          </Stack>
        </Box>
      </Card>

      <Card sx={{ p: 2, mb: 2 }}>
        <Stack direction={{ xs: 'column', lg: 'row' }} spacing={1.5} alignItems={{ lg: 'flex-start' }} flexWrap="wrap" useFlexGap>
          <PeriodSelector />
          <TextField
            size="small"
            label="Search receipts"
            placeholder="Receipt ref, tenant, house or period"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            sx={{ minWidth: 230, flex: { lg: 1 } }}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <Search size={15} aria-hidden="true" />
                </InputAdornment>
              ),
            }}
          />
          <Select
            size="small"
            value={sort}
            onChange={(e) => { setSort(e.target.value as MoneyInSort); setPage(1); }}
            inputProps={{ 'aria-label': 'Sort receipts' }}
            sx={{ minWidth: 165 }}
          >
            {SORT_OPTIONS.map((option) => <MenuItem key={option.value} value={option.value}>{option.label}</MenuItem>)}
          </Select>
          <Select
            size="small"
            displayEmpty
            value={tenderMethod}
            onChange={(e) => { setTenderMethod(e.target.value as TenderMethod | ''); setPage(1); }}
            inputProps={{ 'aria-label': 'Filter by tender method' }}
            sx={{ minWidth: 155 }}
          >
            <MenuItem value="">All tender methods</MenuItem>
            {TENDER_METHODS.map((method) => (
              <MenuItem key={method.value} value={method.value}>{method.label}</MenuItem>
            ))}
          </Select>
          <Select
            size="small"
            value={allocation}
            onChange={(e) => { setAllocation(e.target.value as MoneyInAllocationFilter); setPage(1); }}
            inputProps={{ 'aria-label': 'Filter by allocation state' }}
            sx={{ minWidth: 180 }}
          >
            {ALLOCATION_OPTIONS.map((option) => <MenuItem key={option.value} value={option.value}>{option.label}</MenuItem>)}
          </Select>
          <Select
            size="small"
            value={reconciliation}
            onChange={(e) => { setReconciliation(e.target.value as MoneyInReconciliationFilter); setPage(1); }}
            inputProps={{ 'aria-label': 'Filter by reconciliation' }}
            sx={{ minWidth: 175 }}
          >
            {RECONCILIATION_OPTIONS.map((option) => <MenuItem key={option.value} value={option.value}>{option.label}</MenuItem>)}
          </Select>
          {filtersActive ? (
            <Button size="small" variant="text" onClick={resetFilters}>Clear filters</Button>
          ) : null}
        </Stack>
      </Card>

      {pageNotice && (
        <Alert severity="success" sx={{ mb: 1.5 }} onClose={() => setPageNotice(null)}>
          {pageNotice}
        </Alert>
      )}

      {summary ? (
        <Stack spacing={2} sx={{ mb: 2 }}>
          <Box component="section" aria-label="Money received in selected period">
            <Typography variant="subtitle2" component="h2" sx={{ mb: 1 }}>
              Money received · {period.label}
            </Typography>
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(4, minmax(0, 1fr))' },
                gap: 1.5,
              }}
            >
              <KpiCard
                label="Cash received"
                value={formatCents(summary.receivedCents)}
                note={`${summary.receiptCount} canonical receipt${summary.receiptCount === 1 ? '' : 's'} matching active filters`}
                icon={<Receipt size={16} />}
              />
              <KpiCard
                label="Payments allocated against charges"
                value={formatCents(summary.receiptAppliedCents)}
                note={`Existing credit applied ${formatCents(summary.creditAppliedCents)} (not new money)`}
                accent="success"
              />
              <KpiCard
                label="New tenant credit created"
                value={formatCents(summary.newCreditCents)}
                note={summary.allocationComplete
                  ? `Allocation known for all ${summary.receiptCount} receipt${summary.receiptCount === 1 ? '' : 's'}`
                  : `Allocation known for ${summary.knownAllocationRows} of ${summary.receiptCount} receipt${summary.receiptCount === 1 ? '' : 's'}`}
                accent={summary.allocationComplete ? 'neutral' : 'warning'}
              />
              <KpiCard
                label="Receipt exceptions"
                value={String(summary.exceptionCount)}
                note="Legacy rows or amount-inconsistent settlements in scope"
                icon={<AlertTriangle size={16} />}
                accent={summary.exceptionCount > 0 ? 'error' : 'success'}
              />
            </Box>
          </Box>

          <Box component="section" aria-label="Rent charges in selected period">
            <Typography variant="subtitle2" component="h2" sx={{ mb: 1 }}>
              Charges · {charges?.period ?? period.period}
            </Typography>
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(4, minmax(0, 1fr))' },
                gap: 1.5,
              }}
            >
              <KpiCard
                label="Charges billed in period"
                value={formatCents(charges?.billedCents ?? 0)}
                note={`${charges?.chargeCount ?? 0} charge${(charges?.chargeCount ?? 0) === 1 ? '' : 's'} in ${charges?.period ?? period.period}`}
              />
              <KpiCard
                label="Charge payments recorded"
                value={formatCents(charges?.paidCents ?? 0)}
                note="Applied against charges in this period"
                accent="success"
              />
              <KpiCard
                label="Outstanding on period charges"
                value={formatCents(charges?.outstandingCents ?? 0)}
                note="Unpaid balance on charges billed in this period"
                accent={(charges?.outstandingCents ?? 0) > 0 ? 'warning' : 'success'}
              />
              <KpiCard
                label="Open charges (all periods)"
                value={formatCents(charges?.openOutstandingCents ?? 0)}
                note={`${charges?.openChargeCount ?? 0} open charge${(charges?.openChargeCount ?? 0) === 1 ? '' : 's'} · overdue ${formatCents(charges?.overdueCents ?? 0)}`}
                accent={(charges?.overdueCents ?? 0) > 0 ? 'error' : (charges?.openOutstandingCents ?? 0) > 0 ? 'warning' : 'success'}
              />
            </Box>
          </Box>

          {summary.note ? (
            <Typography variant="caption" color="text.secondary" sx={{ lineHeight: 1.5 }}>
              {summary.note}
            </Typography>
          ) : null}
        </Stack>
      ) : null}

      {breakdowns ? (
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', md: 'repeat(2, minmax(0, 1fr))' },
            gap: 2,
            mb: 2,
            alignItems: 'start',
          }}
        >
          <BreakdownCard
            title="By source"
            description="Receipt count and amounts per canonical source."
            rows={breakdowns.bySource}
            labelFor={(key) => SOURCE_LABELS[key] || key}
            onSelect={(key) => {
              if (visibleSources.includes(key as MoneyInSource)) {
                setSource(key as MoneyInSource);
                setPage(1);
              }
            }}
          />
          <BreakdownCard
            title="By tender method"
            description="How the money was received."
            rows={breakdowns.byTenderMethod}
            labelFor={(key) => TENDER_METHODS.find((method) => method.value === key)?.label || key}
            onSelect={(key) => {
              if (TENDER_METHODS.some((method) => method.value === key)) {
                setTenderMethod(key as TenderMethod);
                setPage(1);
              }
            }}
          />
          <BreakdownCard
            title="By allocation state"
            description="Whether receipts settled rent charges or became credit."
            rows={breakdowns.byAllocation}
            labelFor={(key) => ALLOCATION_LABELS[key] || key}
            onSelect={(key) => {
              if (key in ALLOCATION_LABELS && key !== 'ALL') {
                setAllocation(key as MoneyInAllocationFilter);
                setPage(1);
              }
            }}
          />
          <BreakdownCard
            title="By status"
            description="Canonical receipts are confirmed; reversed rows are excluded from Money In."
            rows={breakdowns.byStatus}
            labelFor={(key) => key}
          />
          <WorkspaceCard
            title="Exceptions & reconciliation"
            description="Legacy or amount-inconsistent receipt rows need review before being relied on as verified settlement evidence."
          >
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))',
                gap: 1.25,
                mb: 1.5,
              }}
            >
              <ExceptionStat label="Exceptions in scope" value={breakdowns.exceptions.count} />
              <ExceptionStat label="Legacy rows" value={breakdowns.exceptions.legacyRows} />
              <ExceptionStat label="Amount inconsistent" value={breakdowns.exceptions.amountInconsistentRows} />
            </Box>
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
              <Button
                size="small"
                variant={reconciliation === 'EXCEPTIONS' ? 'contained' : 'outlined'}
                onClick={() => { setReconciliation(reconciliation === 'EXCEPTIONS' ? 'ALL' : 'EXCEPTIONS'); setPage(1); }}
              >
                {reconciliation === 'EXCEPTIONS' ? 'Showing exceptions' : 'Show exceptions'}
              </Button>
              {hasBanking ? (
                <Button component={Link} href="/transactions/unmatched" size="small" variant="outlined">
                  Unmatched bank queue
                </Button>
              ) : null}
              {hasMpesa && canManageSubmissions ? (
                <Button component={Link} href="/payments/mpesa-submissions" size="small" variant="outlined">
                  M-PESA submissions
                </Button>
              ) : null}
            </Stack>
          </WorkspaceCard>
        </Box>
      ) : null}

      <Card>
        <DataTable
          columns={columns}
          rows={data?.items}
          rowKey={(p) => `${p.listKind ?? 'payment'}:${p._id}`}
          isLoading={isLoading}
          error={error}
          emptyIcon={Receipt}
          emptyTitle="No receipts"
          emptyDescription={
            filtersActive
              ? 'No receipts match these filters for the selected period. Clear filters or change the period.'
              : activeSource === 'ALL'
                ? 'Record a manual payment or reconcile a bank transaction to a house for this period.'
                : activeSource === 'MANUAL'
                  ? 'Manual receipts recorded by operators appear here.'
                  : activeSource === 'MPESA'
                    ? 'Receipts posted from verified M-PESA evidence appear here.'
                    : 'Receipts posted from matched bank transactions appear here.'
          }
          renderMobileCard={(p) => (
            <Card variant="outlined" sx={{ p: 2 }}>
              <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                <Typography fontWeight={600} sx={p.status === 'REVERSED' ? { textDecoration: 'line-through', color: 'text.secondary' } : undefined}>
                  {formatCents(p.grossReceivedCents ?? p.amountCents)}
                </Typography>
                <PaymentStatusChip status={p.status} />
                <PaymentOriginChip origin={p.origin} />
              </Stack>
              <Typography variant="body2" color="text.secondary" component="div" sx={{ mt: 0.5 }}>
                {p.tenantName ?? 'Unknown tenant'} · House {p.houseNumber ?? '—'}
              </Typography>
              <Typography variant="caption" color="text.secondary" component="div">
                {p.paymentReference || 'No reference'} · {p.tenderMethod || 'Tender not recorded'} · {dateFormat(p.paymentDate, 'DD MMM YYYY')}
              </Typography>
              <Typography variant="caption" color="text.secondary" component="div">
                Applied to rent: {p.receiptAppliedCents == null ? 'Not available' : formatCents(p.receiptAppliedCents)}
                {' · '}New credit: {p.newCreditCents == null ? 'Not available' : formatCents(p.newCreditCents)}
              </Typography>
              <Button size="small" sx={{ mt: 1 }} onClick={() => setSelectedPayment(p)}>View payment details</Button>
            </Card>
          )}
        />
        {data && data.pagination.totalPages > 1 && (
          <Box sx={{ display: 'flex', justifyContent: 'center', py: 2 }}>
            <Pagination count={data.pagination.totalPages} page={page} onChange={(_, p) => setPage(p)} size="small" />
          </Box>
        )}
      </Card>

      <Dialog open={Boolean(selectedPayment)} onClose={() => setSelectedPayment(null)} fullWidth maxWidth="md">
        <DialogTitle>Payment details</DialogTitle>
        <DialogContent dividers>
          {selectedPayment ? (
            <Stack spacing={2}>
              <Box>
                <Typography variant="h6">{formatCents(selectedPayment.grossReceivedCents ?? selectedPayment.amountCents)} received</Typography>
                <Typography variant="body2" color="text.secondary">
                  {selectedPayment.tenantName ?? 'Unknown tenant'} · House {selectedPayment.houseNumber ?? '—'} · {dateFormat(selectedPayment.paymentDate, 'DD MMM YYYY')}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  {selectedPayment.origin} · {selectedPayment.tenderMethod ?? 'Tender not recorded'} · {selectedPayment.paymentReference || 'No receipt reference'}
                </Typography>
                <Stack direction="row" spacing={1} sx={{ mt: 1 }} flexWrap="wrap" useFlexGap>
                  <PaymentOriginChip origin={selectedPayment.origin} />
                  <PaymentStatusChip status={selectedPayment.status} />
                  {selectedPayment.isMoneyReceived === false ? <Alert severity="info" sx={{ py: 0 }}>Credit application, not new money.</Alert> : null}
                </Stack>
              </Box>
              {selectedPayment.legacy ? (
                <Alert severity="warning">Legacy receipt row: settlement evidence has not been verified against the original source.</Alert>
              ) : null}
              {selectedPayment.sourceAmountConsistent === false ? (
                <Alert severity="warning">Source amount is inconsistent with the settled amount. Review before relying on this receipt.</Alert>
              ) : null}
              {selectedPayment.settlementIdentity && selectedPayment.settlementIdentity !== 'VERIFIED' ? (
                <Alert severity="warning">Settlement identity is {selectedPayment.settlementIdentity}. The receipt and its allocation may not reconcile.</Alert>
              ) : null}
              <Divider />
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(3, 1fr)' }, gap: 2 }}>
                <Box><Typography variant="caption" color="text.secondary">Gross received</Typography><Typography fontWeight={600}>{formatCents(selectedPayment.grossReceivedCents ?? selectedPayment.amountCents)}</Typography></Box>
                <Box><Typography variant="caption" color="text.secondary">This receipt applied to rent</Typography><Typography fontWeight={600}>{selectedPayment.receiptAppliedCents == null ? 'Not available' : formatCents(selectedPayment.receiptAppliedCents)}</Typography></Box>
                <Box><Typography variant="caption" color="text.secondary">Existing credit applied</Typography><Typography fontWeight={600}>{selectedPayment.creditAppliedCents == null ? 'Not available' : formatCents(selectedPayment.creditAppliedCents)}</Typography></Box>
                <Box><Typography variant="caption" color="text.secondary">New credit carried forward</Typography><Typography fontWeight={600}>{selectedPayment.newCreditCents == null ? 'Not available' : formatCents(selectedPayment.newCreditCents)}</Typography></Box>
                <Box><Typography variant="caption" color="text.secondary">Credit before receipt</Typography><Typography fontWeight={600}>{selectedPayment.creditBeforeCents == null ? 'Not available' : formatCents(selectedPayment.creditBeforeCents)}</Typography></Box>
                <Box><Typography variant="caption" color="text.secondary">Credit remaining after settlement</Typography><Typography fontWeight={600}>{selectedPayment.creditRemainingCents == null ? 'Not available' : formatCents(selectedPayment.creditRemainingCents)}</Typography></Box>
                <Box><Typography variant="caption" color="text.secondary">Credit after receipt</Typography><Typography fontWeight={600}>{selectedPayment.creditAfterCents == null ? 'Not available' : formatCents(selectedPayment.creditAfterCents)}</Typography></Box>
                <Box><Typography variant="caption" color="text.secondary">Source tenancy status</Typography><Typography fontWeight={600}>{selectedPayment.sourceTenancyStatus ?? 'Not available'}</Typography></Box>
                <Box><Typography variant="caption" color="text.secondary">Receipt source consistent</Typography><Typography fontWeight={600}>{selectedPayment.sourceAmountConsistent == null ? 'Not available' : selectedPayment.sourceAmountConsistent ? 'Yes' : 'No'}</Typography></Box>
              </Box>
              <Divider />
              <Box>
                <Typography fontWeight={600} sx={{ mb: 1 }}>Rent charges settled</Typography>
                {(selectedPayment.allocationBreakdown ?? []).length ? (
                  <Stack spacing={1}>
                    {selectedPayment.allocationBreakdown!.map((allocation, index) => (
                      <Box key={`${allocation.rentChargeId ?? allocation.paymentId ?? index}:${allocation.period}:${allocation.chargeType}`} sx={{ p: 1.25, border: 1, borderColor: 'divider', borderRadius: 1 }}>
                        <Stack direction="row" justifyContent="space-between" spacing={2} alignItems="flex-start">
                          <Box sx={{ minWidth: 0 }}>
                            <Typography fontWeight={600}>{allocation.chargeType} · {allocation.period}</Typography>
                            <Typography variant="body2" color="text.secondary">House {allocation.houseNumber ?? '—'} · {allocation.fundingSource === 'EXISTING_CREDIT' ? 'Existing tenant credit' : 'This receipt'}</Typography>
                            <Typography variant="caption" color="text.secondary">{allocation.destinationVerified ? 'Allocation destination verified' : 'Allocation destination not verified'}</Typography>
                          </Box>
                          <Typography fontWeight={600} sx={{ whiteSpace: 'nowrap' }}>{formatCents(allocation.amountCents)}</Typography>
                        </Stack>
                      </Box>
                    ))}
                  </Stack>
                ) : (
                  <Typography variant="body2" color="text.secondary">No rent-charge allocations were recorded for this receipt. Any unallocated amount is shown as new tenant credit above.</Typography>
                )}
              </Box>
              {selectedPayment.currentAccountPosition ? (
                <Alert severity="info">
                  Current tenant account position (as of {dateFormat(selectedPayment.currentAccountPosition.asOf, 'DD MMM YYYY, HH:mm')}): credit {formatCents(selectedPayment.currentAccountPosition.creditCents)}, outstanding {formatCents(selectedPayment.currentAccountPosition.outstandingCents)}, net {formatCents(selectedPayment.currentAccountPosition.netCents)}. This is the current position, not a historical balance snapshot at the time of receipt.
                </Alert>
              ) : null}
              <Typography variant="caption" color="text.secondary">
                Receipt reconciliation: {selectedPayment.receiptReconciliation ?? 'not available'} · Credit reconciliation: {selectedPayment.creditReconciliation ?? 'not available'} · Settlement identity: {selectedPayment.settlementIdentity ?? 'not available'}
              </Typography>
            </Stack>
          ) : null}
        </DialogContent>
        <DialogActions><Button onClick={() => setSelectedPayment(null)}>Close</Button></DialogActions>
      </Dialog>
      {recordOpen && (
        <RecordPaymentDialog
          open={recordOpen}
          initialEstateId={estateScope}
          initialTenantId={recordPresetTenantId}
          onClose={() => {
            setRecordOpen(false);
            setRecordPresetTenantId(null);
            autoOpenedRecordRef.current = false;
          }}
          onSaved={(notice) => {
            setRecordOpen(false);
            setRecordPresetTenantId(null);
            autoOpenedRecordRef.current = false;
            setPageNotice(notice);
            queryClient.invalidateQueries({ queryKey: estateKeys.paymentsFamily() });
          }}
        />
      )}
    </>
  );
}

function BreakdownCard({
  title,
  description,
  rows,
  labelFor,
  onSelect,
}: {
  title: string;
  description: string;
  rows: PaymentBreakdownRow[];
  labelFor: (key: string) => string;
  onSelect?: (key: string) => void;
}) {
  return (
    <WorkspaceCard title={title} description={description}>
      {rows.length === 0 ? (
        <Typography variant="body2" color="text.secondary">No receipts in this filter scope.</Typography>
      ) : (
        <Stack spacing={1.25} divider={<Divider flexItem />}>
          {rows.map((row) => (
            <Box key={row.key}>
              <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
                {onSelect ? (
                  <Button
                    size="small"
                    variant="text"
                    onClick={() => onSelect(row.key)}
                    sx={{ p: 0, minWidth: 0, fontWeight: 600 }}
                  >
                    {labelFor(row.label)}
                  </Button>
                ) : (
                  <Typography variant="body2" fontWeight={600}>{labelFor(row.label)}</Typography>
                )}
                <Typography variant="body2" color="text.secondary">
                  {row.count} receipt{row.count === 1 ? '' : 's'}
                </Typography>
              </Stack>
              <Typography variant="caption" color="text.secondary" component="div">
                Received {formatCents(row.receivedCents)} · Applied to rent {formatCents(row.receiptAppliedCents)}
              </Typography>
              <Typography variant="caption" color="text.secondary" component="div">
                Credit applied {formatCents(row.creditAppliedCents)} · New credit {formatCents(row.newCreditCents)}
              </Typography>
            </Box>
          ))}
        </Stack>
      )}
    </WorkspaceCard>
  );
}

function ExceptionStat({ label, value }: { label: string; value: number }) {
  return (
    <Box sx={{ p: 1.25, border: '1px solid', borderColor: 'divider', borderRadius: 1.5, bgcolor: '#F8FAFC' }}>
      <Typography variant="caption" color="text.secondary" component="div">{label}</Typography>
      <Typography fontWeight={700} sx={{ fontVariantNumeric: 'tabular-nums' }}>{value}</Typography>
    </Box>
  );
}

function RecordPaymentDialog({
  open,
  initialEstateId,
  initialTenantId,
  onClose,
  onSaved,
}: {
  open: boolean;
  initialEstateId: string | null;
  initialTenantId?: string | null;
  onClose: () => void;
  onSaved: (notice: string) => void;
}) {
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down('sm'));
  const connectivity = useConnectivity();
  const canReach = connectivity.state === 'online' || connectivity.state === 'syncing' || connectivity.state === 'sync-error';
  const { estates } = useVisibleEstates();
  const [selection, dispatchSelection] = useReducer(
    recordPaymentSelectionReducer,
    initialRecordPaymentSelection(initialEstateId, initialTenantId)
  );
  const { estateId, tenantId, tenancyId } = selection;
  const [amountKes, setAmountKes] = useState('');
  const [reference, setReference] = useState('');
  const [paymentDate, setPaymentDate] = useState(() => nairobiToday());
  // Operator must choose the method explicitly (do not default to MPESA).
  const [tenderMethod, setTenderMethod] = useState<TenderMethod | ''>('');
  const [formError, setFormError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [balanceAfter, setBalanceAfter] = useState<number | null>(null);
  // Stable for one intended submission; regenerated only for a fresh form attempt.
  const [idempotencyKey, setIdempotencyKey] = useState(() => newManualPaymentIdempotencyKey());

  // Single-estate users: the estate is unambiguous, so preselect it.
  useEffect(() => {
    if (!estateId && estates && estates.length === 1) dispatchSelection({ type: 'estate', estateId: estates[0]!._id });
  }, [estates, estateId]);

  const resetAttempt = () => {
    setFormError(null); setSuccess(null); setBalanceAfter(null);
    setIdempotencyKey(newManualPaymentIdempotencyKey());
  };

  // Tenants of the selected estate only (server scopes by estate and by the user's access).
  const tenantsQuery = useQuery({
    queryKey: ['payments', 'record', 'tenants', estateId],
    queryFn: () => tenantsApi.list(tenantListQueryForEstate(estateId)),
    enabled: open && Boolean(estateId),
    staleTime: 30_000,
  });
  const tenantOptions = tenantsQuery.data;
  const selectedTenant = (tenantOptions ?? []).find((t) => t._id === tenantId) ?? null;

  // If a one-shot preset no longer resolves in this estate, clear it rather
  // than keeping a tenant id that the operator did not choose here.
  useEffect(() => {
    if (!tenantId || !tenantsQuery.isSuccess) return;
    if (!(tenantOptions ?? []).some((t) => t._id === tenantId)) {
      dispatchSelection({ type: 'tenant', tenantId: '' });
    }
  }, [tenantId, tenantOptions, tenantsQuery.isSuccess]);

  const contextQuery = useQuery({
    queryKey: ['payments', 'tenant-context', tenantId, paymentDate],
    queryFn: () => paymentsApi.tenantContext({ tenantId, paymentDate }),
    enabled: open && Boolean(tenantId) && Boolean(paymentDate),
    staleTime: 0,
  });
  const ctx = contextQuery.data;
  const chosen = ctx?.tenancies.find((t) => t.tenancyId === tenancyId) ?? null;
  // The chosen tenancy must cover the CURRENT payment date; otherwise force a re-pick.
  const tenancyValid = Boolean(chosen && chosen.coversPaymentDate === true);
  useEffect(() => {
    if (ctx && tenancyId && !tenancyValid) dispatchSelection({ type: 'tenancy', tenancyId: '' });
  }, [ctx, tenancyId, tenancyValid]);
  const balanceLabel = formatTenantBalance(ctx?.account?.netCents ?? null);

  const mutation = useMutation({
    mutationFn: () => {
      return paymentsApi.create(buildManualPaymentInput({
        tenantId,
        tenancyId,
        houseId: chosen?.houseId ?? '',
        amountKes,
        paymentDate,
        tenderMethod,
        reference,
        idempotencyKey,
      }));
    },
    onSuccess: (res) => {
      setFormError(null);
      const afterCents = res.balanceAfterCents ?? res.remainingBalanceCents ?? null;
      setBalanceAfter(afterCents);
      const afterLabel = formatTenantBalance(afterCents);
      const notice = res.reused
        ? (afterLabel
          ? `Payment already recorded (idempotent). Tenant account: ${afterLabel}.`
          : 'Payment already recorded (idempotent — no double allocation).')
        : (afterLabel
          ? `Payment recorded. Tenant account now: ${afterLabel}.`
          : 'Payment recorded.');
      setSuccess(notice);
      // New key for any subsequent distinct submission from a reopened form.
      setIdempotencyKey(newManualPaymentIdempotencyKey());
      onSaved(notice);
    },
    onError: (err) => {
      setSuccess(null);
      setBalanceAfter(null);
      // Keep the same idempotencyKey so a retry of this submission is safe.
      setFormError(err instanceof ApiError ? err.message : err instanceof Error ? err.message : 'Unable to record payment');
    },
  });

  const canSubmit = Boolean(
    canReach
    && tenantId
    && tenancyId
    && tenancyValid
    && amountKes
    && paymentDate
    && tenderMethod
    && !mutation.isPending
    && !contextQuery.isFetching
  );

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="xs" fullScreen={fullScreen}>
      <DialogTitle>Record payment</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          {!canReach && <Alert severity="warning">Recording a payment requires connectivity.</Alert>}
          {formError && <Alert severity="error">{formError}</Alert>}
          {success && <Alert severity="success">{success}</Alert>}

          <TextField
            label="Estate"
            select
            value={estateId}
            onChange={(e) => {
              dispatchSelection({ type: 'estate', estateId: e.target.value });
              resetAttempt();
            }}
            required
          >
            {(estates ?? []).map((e) => <MenuItem key={e._id} value={e._id}>{e.name}</MenuItem>)}
          </TextField>

          <Autocomplete
            options={tenantOptions ?? []}
            value={selectedTenant}
            loading={tenantsQuery.isFetching}
            disabled={!estateId}
            getOptionLabel={(t) => (t.phone ? `${t.name} · ${t.phone}` : t.name)}
            isOptionEqualToValue={(a, b) => a._id === b._id}
            noOptionsText="No tenants in this estate"
            onChange={(_, t) => {
              dispatchSelection({ type: 'tenant', tenantId: t?._id ?? '' });
              resetAttempt();
            }}
            renderInput={(params) => (
              <TextField {...params} label="Tenant who paid" required helperText="Choose the tenant explicitly" />
            )}
          />

          {tenantsQuery.isError && <Alert severity="error">Could not load tenants. Nothing was changed.</Alert>}

          {tenantId && (
            contextQuery.isError ? (
              <Alert severity="error">Could not load this tenant’s houses. Nothing was changed.</Alert>
            ) : ctx ? (
              <>
                <TextField
                  label="House / tenancy"
                  select
                  value={tenancyId}
                  onChange={(e) => { dispatchSelection({ type: 'tenancy', tenancyId: e.target.value }); resetAttempt(); }}
                  required
                  SelectProps={{ displayEmpty: true }}
                  helperText="Only tenancies that covered the payment date can be chosen"
                >
                  <MenuItem value="" disabled>Select house</MenuItem>
                  {ctx.tenancies.map((t) => (
                    <MenuItem key={t.tenancyId} value={t.tenancyId} disabled={t.coversPaymentDate !== true}>
                      {`House ${t.houseNumber ?? 'unknown'} · ${dateFormat(t.startAt, 'DD MMM YYYY')} – ${t.endAt ? dateFormat(t.endAt, 'DD MMM YYYY') : 'present'}${t.status === 'ACTIVE' ? ' (current)' : ''}${t.coversPaymentDate === true ? '' : ' — not covering this date'}`}
                    </MenuItem>
                  ))}
                </TextField>
                {ctx.tenancies.length === 0 && (
                  <Alert severity="warning">This tenant has no tenancy to record a payment against.</Alert>
                )}
                <Alert severity="info">
                  Tenant account: {balanceLabel ?? 'unavailable'}
                </Alert>
              </>
            ) : (
              <Typography variant="body2" color="text.secondary">Loading houses…</Typography>
            )
          )}

          <TextField
            label="Amount (KES)"
            type="number"
            value={amountKes}
            onChange={(e) => setAmountKes(e.target.value)}
            required
          />

          <TextField
            label="Payment date"
            type="date"
            value={paymentDate}
            onChange={(e) => {
              setPaymentDate(e.target.value);
              resetAttempt();
            }}
            InputLabelProps={{ shrink: true }}
            helperText="Defaults to today (Africa/Nairobi). The chosen tenancy must have covered this date."
          />

          <TextField
            label="Payment method"
            select
            value={tenderMethod}
            onChange={(e) => setTenderMethod(e.target.value as TenderMethod)}
            required
            SelectProps={{ displayEmpty: true }}
            helperText="Choose how this payment was received"
          >
            <MenuItem value="" disabled>
              Select method
            </MenuItem>
            {TENDER_METHODS.map((m) => (
              <MenuItem key={m.value} value={m.value}>{m.label}</MenuItem>
            ))}
          </TextField>

          <TextField
            label="Reference (optional)"
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            helperText="Optional external reference. Unique per client. Retries of this submission reuse the same internal identity."
          />

          {balanceAfter != null && (
            <Typography variant="caption" color="text.secondary">
              Updated tenant account: {formatTenantBalance(balanceAfter) ?? '—'}
            </Typography>
          )}

          <Typography variant="caption" color="text.secondary">
            The chosen house records where the money was received. Existing tenant credit is applied first, then this receipt, against the tenant’s oldest obligations across all their tenancies in this estate; any excess becomes credit. Recording does not generate rent charges.
          </Typography>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Close</Button>
        <Button
          variant="contained"
          disabled={!canSubmit}
          onClick={() => {
            setFormError(null);
            // Do not regenerate idempotencyKey here — retries of the same attempt must reuse it.
            mutation.mutate();
          }}
        >
          {mutation.isPending ? 'Saving…' : 'Record'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
