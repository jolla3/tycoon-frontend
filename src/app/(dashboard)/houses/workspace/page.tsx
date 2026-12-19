'use client';

// House operations workspace. Occupancy, tenancies, charges, readings and
// payments come from GET /houses/:id; ledger-known arrears remain on the
// dedicated billing account endpoint so the two figures are never conflated.

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  Box,
  Button,
  Chip,
  Divider,
  Skeleton,
  Stack,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tabs,
  Typography,
} from '@mui/material';
import { ArrowLeft, Gauge, Home } from 'lucide-react';
import { PageHeader } from '@/components/layout/page-header';
import { FreshnessBadge } from '@/components/data-display/freshness-badge';
import { KpiCard } from '@/components/data-display/kpi-card';
import { PaymentOriginChip, PaymentStatusChip } from '@/components/data-display/status-chip';
import {
  housesApi,
  type HouseBillingConfig,
  type HouseChargeRow,
  type HouseDetail,
  type HouseUtilityOtherSummary,
  type HouseUtilityTypeSummary,
} from '@/lib/api/houses';
import { billingApi } from '@/lib/api/billing';
import { apiErrorMessage } from '@/lib/api/client';
import { formatAmount, formatCents, formatMaybeCents, UNAVAILABLE } from '@/lib/formatting/currency';
import { dateFormat } from '@/lib/dates/period';
import { useCachedQuery } from '@/hooks/use-cached-query';
import { useSession } from '@/features/auth/session-context';
import { identityKeyFromUser } from '@/lib/session/local-session-marker';
import { permissions } from '@/lib/permissions/permissions';
import { openWorkspace, openScopedList, readListScopeEstate, readWorkspaceId } from '@/lib/navigation/workspace';
import { KnownArrearsCard, MetricCard } from '@/features/finance/metric-card';
import { UtilitiesReadingsCard } from '@/features/utilities/readings-card';
import { ManualUtilityChargeButton } from '@/features/utilities/utility-billing-panel';
import { formatMilliFixed, formatRatePerUnit, utilityUnit } from '@/features/utilities/utility-format';
import { WorkspaceCard, WorkspaceEmpty, WorkspaceStatusChip } from '@/features/workspaces/workspace-ui';
import type { PaymentOrigin, PaymentStatus } from '@/types/api';

const TABS = ['Overview', 'Tenancy', 'Billing config', 'Utilities & readings', 'Charges & history', 'Payments', 'Activity'] as const;
type HouseTab = (typeof TABS)[number];

const METHOD_LABELS: Record<string, string> = {
  FIXED: 'Fixed recurring',
  METERED: 'Metered (approved readings × effective rate)',
  MANUAL: 'Manual operator-assessed charge',
};

const ATTRIBUTION_LABELS: Record<string, string> = {
  CURRENT_TENANCY: 'Current tenancy',
  PREVIOUS_TENANCY: 'Previous tenancy',
  UNATTRIBUTED_LEGACY: 'Unattributed legacy (no tenancy)',
};

export default function HouseWorkspacePage() {
  const router = useRouter();
  const qc = useQueryClient();
  const { user } = useSession();
  const identity = user ? identityKeyFromUser(user) : 'anon';
  const canManage = user ? permissions.canManageHouses(user.role) : false;
  const [houseId, setHouseId] = useState('');
  const [tab, setTab] = useState<HouseTab>('Overview');

  useEffect(() => {
    const id = readWorkspaceId('house');
    if (id) setHouseId(id);
  }, []);

  const { data: house, isLoading, error, freshness, cachedAt } = useCachedQuery(
    `${identity}:houses:detail:${houseId}`,
    ['house', houseId],
    () => housesApi.get(houseId),
    { enabled: Boolean(houseId) }
  );
  const {
    data: account,
    isLoading: accountLoading,
    error: accountError,
  } = useQuery({
    queryKey: ['house-billing-account', houseId],
    queryFn: () => billingApi.houseAccount(houseId),
    enabled: Boolean(houseId),
  });

  if (!houseId) {
    return (
      <Alert severity="info">
        No house selected.
        <Button size="small" sx={{ ml: 2 }} onClick={() => openScopedList('/houses', readListScopeEstate(), router)}>
          Back to houses
        </Button>
      </Alert>
    );
  }
  if (isLoading) {
    return (
      <Stack spacing={2}>
        <Skeleton height={48} />
        <Skeleton height={120} />
        <Skeleton height={240} />
      </Stack>
    );
  }
  if (error || !house) {
    return (
      <Alert severity="error" role="alert">
        {apiErrorMessage(error, 'Unable to load house workspace.')}
        <Button size="small" sx={{ ml: 2 }} onClick={() => openScopedList('/houses', readListScopeEstate(), router)}>
          Back
        </Button>
      </Alert>
    );
  }

  const h = house as HouseDetail;
  const totals = h.totals;
  const state = h.occupancyState ?? h.state ?? (!h.isActive ? 'INACTIVE' : h.status === 'occupied' ? 'OCCUPIED' : 'VACANT');
  const currentTenancy = h.currentTenancy ?? null;
  const utilitySummary = h.utilitySummary;
  const readingsSummary = h.readingsSummary;
  const outstandingReadings = h.outstandingReadings ?? [];
  const currentTenant = currentTenancy?.tenant ?? h.tenant ?? null;

  const invalidateAfterUtilityAction = () => {
    qc.invalidateQueries({ queryKey: ['house-billing-account', houseId] });
    qc.invalidateQueries({ queryKey: ['house', houseId] });
    qc.invalidateQueries({ queryKey: ['estate-workspace'] });
    qc.invalidateQueries({ queryKey: ['tenants'] });
    qc.invalidateQueries({ queryKey: ['reports'] });
  };

  return (
    <>
      <PageHeader
        title={`House ${h.houseNumber}`}
        description={[h.estate?.name, h.houseType?.name || 'Unassigned type', state === 'OCCUPIED' ? 'Occupied' : state === 'VACANT' ? 'Vacant' : 'Inactive'].filter(Boolean).join(' · ')}
        actions={
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
            {currentTenant ? (
              <Button size="small" variant="contained" onClick={() => openWorkspace('tenant', currentTenant._id, router)}>
                Tenant workspace
              </Button>
            ) : null}
            {h.estate ? (
              <Button size="small" variant="outlined" onClick={() => openWorkspace('estate', h.estate!._id, router)}>
                Estate
              </Button>
            ) : null}
            <Button
              variant="outlined"
              size="small"
              startIcon={<ArrowLeft size={16} />}
              onClick={() => openScopedList('/houses', h.estateId, router)}
            >
              All houses
            </Button>
          </Stack>
        }
      />

      {freshness !== 'live' ? (
        <Box sx={{ mb: 1.5 }}>
          <FreshnessBadge freshness={freshness} cachedAt={cachedAt} />
        </Box>
      ) : null}

      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', md: 'repeat(4, minmax(0, 1fr))' },
          gap: 1.5,
          mb: 2,
        }}
      >
        <KpiCard
          label="Occupancy state"
          value={<WorkspaceStatusChip status={state} />}
          note={state === 'VACANT' ? 'No active tenancy' : state === 'INACTIVE' ? 'Excluded from active inventory' : currentTenant ? currentTenant.name : 'Active tenancy'}
          icon={<Home size={16} />}
        />
        <KpiCard label="Listed monthly rent" value={formatAmount(h.monthlyRent)} note={h.dueDay != null ? `Due day ${h.dueDay}` : undefined} />
        <KpiCard label="House-wide billed (all charges)" value={formatMaybeCents(totals?.billedCents)} />
        <KpiCard label="House-wide paid" value={formatMaybeCents(totals?.paidCents)} accent="success" />
        <KpiCard
          label="Open charge balance"
          value={formatMaybeCents(totals?.outstandingCents)}
          note={totals ? `Overdue ${formatCents(totals.overdueCents)}` : undefined}
          accent={(totals?.outstandingCents ?? 0) > 0 ? 'warning' : 'success'}
        />
        <KpiCard
          label={`Current period outstanding · ${totals?.period ?? UNAVAILABLE}`}
          value={formatMaybeCents(totals?.currentPeriodOutstandingCents)}
        />
        <KnownArrearsCard
          label="Current tenancy ledger balance"
          knownArrearsCents={account?.totals.currentTenancyBalanceCents}
          verifiedFullObligation={account?.totals.currentTenancyBalanceVerified}
          loading={accountLoading}
          loadFailed={Boolean(accountError)}
        />
        <KpiCard
          label={`Utility outstanding · ${utilitySummary?.period ?? UNAVAILABLE}`}
          value={formatMaybeCents(utilitySummary?.outstandingCents)}
          note={`${readingsSummary?.pending ?? 0} pending reading(s)`}
          icon={<Gauge size={16} />}
        />
      </Box>

      {accountError ? (
        <Alert severity="warning" sx={{ mb: 2 }}>
          Ledger arrears could not be loaded, so those figures are shown as unavailable rather than zero.
        </Alert>
      ) : null}

      <Tabs
        value={tab}
        onChange={(_, value: HouseTab) => setTab(value)}
        sx={{ mb: 2, borderBottom: '1px solid', borderColor: 'divider' }}
        variant="scrollable"
        aria-label="House workspace sections"
      >
        {TABS.map((label) => <Tab key={label} value={label} label={label} />)}
      </Tabs>

      {tab === 'Overview' && (
        <Stack spacing={2}>
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: { xs: '1fr', lg: 'minmax(0, 1fr) minmax(0, 1fr)' },
              gap: 2,
              alignItems: 'start',
            }}
          >
            <WorkspaceCard title="Property attributes" description="Static house configuration and estate linkage.">
              <Stack spacing={1} divider={<Divider flexItem />}>
                <DetailRow label="Estate" value={h.estate ? (
                  <Button size="small" variant="text" sx={{ p: 0, minWidth: 0 }} onClick={() => openWorkspace('estate', h.estate!._id, router)}>
                    {h.estate.name}
                  </Button>
                ) : 'Not available'} />
                <DetailRow label="House type" value={h.houseType?.name || 'Unassigned'} />
                <DetailRow label="State" value={<WorkspaceStatusChip status={state} />} />
                <DetailRow label="Active in inventory" value={h.isActive === false ? 'No' : 'Yes'} />
                <DetailRow label="Listed monthly rent" value={formatAmount(h.monthlyRent)} />
                <DetailRow label="Due day" value={h.dueDay != null ? String(h.dueDay) : h.estate?.defaultDueDay != null ? `${h.estate.defaultDueDay} (estate default)` : 'Not available'} />
                <DetailRow label="Type default rent" value={h.houseType?.defaultRentCents != null ? formatCents(h.houseType.defaultRentCents) : 'Not configured'} />
              </Stack>
            </WorkspaceCard>

            <WorkspaceCard
              title="Occupancy & tenancy"
              description="Current occupant is derived from the active tenancy, never from house-wide balances."
              actions={currentTenant ? (
                <Button size="small" variant="outlined" onClick={() => openWorkspace('tenant', currentTenant._id, router)}>Open tenant</Button>
              ) : undefined}
            >
              {currentTenancy ? (
                <Stack spacing={1}>
                  <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                    <Typography
                      component="button"
                      onClick={() => openWorkspace('tenant', currentTenancy.tenantId, router)}
                      sx={{ background: 'none', border: 0, p: 0, cursor: 'pointer', color: 'primary.main', fontWeight: 600, font: 'inherit', fontSize: '1rem' }}
                    >
                      {currentTenancy.tenantName || currentTenant?.name || 'Unknown tenant'}
                    </Typography>
                    <WorkspaceStatusChip status={currentTenancy.status} />
                  </Stack>
                  <Typography variant="body2" color="text.secondary">
                    {currentTenant?.phone || currentTenancy.tenantPhone || 'No phone on file'}
                  </Typography>
                  <Typography variant="caption" color="text.secondary" component="div">
                    Tenancy period {dateFormat(currentTenancy.startAt, 'DD MMM YYYY')} – {currentTenancy.endAt ? dateFormat(currentTenancy.endAt, 'DD MMM YYYY') : 'present'}
                  </Typography>
                  <Alert severity="info" sx={{ mt: 0.5 }}>
                    House-wide balances include previous tenancies and legacy charges. Check the arrears cards before attributing anything to this occupant.
                  </Alert>
                </Stack>
              ) : (
                <Stack spacing={1}>
                  <WorkspaceStatusChip status={state} />
                  <Typography variant="body2" color="text.secondary">
                    {state === 'INACTIVE'
                      ? 'This house is inactive and should not be assigned or billed.'
                      : 'No active tenancy. Previous tenancies and legacy balances remain visible under Tenancy and Charges.'}
                  </Typography>
                </Stack>
              )}
              <Stack direction="row" spacing={1} sx={{ mt: 1.5 }} flexWrap="wrap" useFlexGap>
                <Button size="small" variant="outlined" onClick={() => setTab('Tenancy')}>Tenancy history ({h.tenancies?.length ?? 0})</Button>
                <Button size="small" variant="outlined" onClick={() => setTab('Utilities & readings')}>Utilities</Button>
              </Stack>
            </WorkspaceCard>
          </Box>

          <WorkspaceCard
            title="Utility snapshot"
            description="Current-period utility charges and reading status for this house."
            actions={<Button size="small" variant="outlined" onClick={() => setTab('Utilities & readings')}>Open utilities</Button>}
          >
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', md: 'repeat(4, minmax(0, 1fr))' },
                gap: 1.5,
              }}
            >
              <MetricCard label={`Utility billed · ${utilitySummary?.period ?? UNAVAILABLE}`} value={formatMaybeCents(utilitySummary?.billedCents)} minWidth={0} />
              <MetricCard label={`Utility paid · ${utilitySummary?.period ?? UNAVAILABLE}`} value={formatMaybeCents(utilitySummary?.paidCents)} minWidth={0} />
              <MetricCard label={`Utility outstanding · ${utilitySummary?.period ?? UNAVAILABLE}`} value={formatMaybeCents(utilitySummary?.outstandingCents)} minWidth={0} />
              <MetricCard
                label="Readings"
                value={`${readingsSummary?.approved ?? 0} approved`}
                caveat={`${readingsSummary?.pending ?? 0} pending · ${readingsSummary?.rejected ?? 0} rejected`}
                minWidth={0}
              />
            </Box>
            {outstandingReadings.length > 0 ? (
              <Stack spacing={1} sx={{ mt: 1.5 }}>
                {outstandingReadings.map((item, index) => (
                  <Alert key={`${item.utilityType}:${item.period}:${item.reason}:${index}`} severity={item.reason === 'MISSING_APPROVED_READING' ? 'warning' : 'info'}>
                    {item.utilityType} · {item.period} · {item.reason === 'MISSING_APPROVED_READING'
                      ? 'No approved reading for the current period.'
                      : `Reading awaiting approval${item.readingMilli != null ? ` (${formatMilliFixed(item.readingMilli)} ${utilityUnit(item.utilityType)})` : ''}.`}
                  </Alert>
                ))}
              </Stack>
            ) : (
              <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 1.5 }}>
                No outstanding reading work for configured metered utilities in the current period.
              </Typography>
            )}
          </WorkspaceCard>
        </Stack>
      )}

      {tab === 'Tenancy' && (
        <Stack spacing={2}>
          <WorkspaceCard
            title="Current tenancy"
            description="Active occupancy record for this house."
            actions={h.estate ? (
              <Button size="small" variant="outlined" onClick={() => openScopedList('/houses', h.estate!._id, router)}>Estate houses</Button>
            ) : undefined}
          >
            {currentTenancy ? (
              <Stack spacing={1} divider={<Divider flexItem />}>
                <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                  <Typography
                    component="button"
                    onClick={() => openWorkspace('tenant', currentTenancy.tenantId, router)}
                    sx={{ background: 'none', border: 0, p: 0, cursor: 'pointer', color: 'primary.main', fontWeight: 600, font: 'inherit', fontSize: '1rem' }}
                  >
                    {currentTenancy.tenantName || currentTenant?.name || 'Unknown tenant'}
                  </Typography>
                  <WorkspaceStatusChip status={currentTenancy.status} />
                </Stack>
                <Typography variant="body2" color="text.secondary">
                  Phone: {currentTenant?.phone || currentTenancy.tenantPhone || 'Not recorded'}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  Started {dateFormat(currentTenancy.startAt, 'DD MMM YYYY')} · {currentTenancy.endAt ? `Ended ${dateFormat(currentTenancy.endAt, 'DD MMM YYYY')}` : 'Ongoing'}
                </Typography>
              </Stack>
            ) : (
              <WorkspaceEmpty>No active tenancy for this house.</WorkspaceEmpty>
            )}
          </WorkspaceCard>

          <WorkspaceCard title={`Previous tenancies (${h.previousTenancies?.length ?? 0})`} description="Closed tenancy records, newest first.">
            {(h.previousTenancies ?? []).length === 0 ? (
              <WorkspaceEmpty>No previous tenancies recorded.</WorkspaceEmpty>
            ) : (
              <TableContainer>
                <Table size="small" aria-label="House previous tenancies">
                  <TableHead>
                    <TableRow>
                      <TableCell>Tenant</TableCell>
                      <TableCell>Status</TableCell>
                      <TableCell>Start</TableCell>
                      <TableCell>End</TableCell>
                      <TableCell>Close reason</TableCell>
                      <TableCell align="right">Action</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {h.previousTenancies!.map((tenancy) => (
                      <TableRow key={tenancy._id}>
                        <TableCell>{tenancy.tenantName || 'Unknown tenant'}</TableCell>
                        <TableCell><WorkspaceStatusChip status={tenancy.status} /></TableCell>
                        <TableCell>{dateFormat(tenancy.startAt, 'DD MMM YYYY')}</TableCell>
                        <TableCell>{tenancy.endAt ? dateFormat(tenancy.endAt, 'DD MMM YYYY') : '—'}</TableCell>
                        <TableCell>{tenancy.closeReason || '—'}</TableCell>
                        <TableCell align="right">
                          <Button size="small" variant="text" onClick={() => openWorkspace('tenant', tenancy.tenantId, router)}>Open tenant</Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            )}
          </WorkspaceCard>
        </Stack>
      )}

      {tab === 'Billing config' && (
        <Stack spacing={2}>
          <WorkspaceCard
            title="Billing configuration"
            description="Fixed, metered and manual billing lines configured for this house. Configuration changes are managed from the houses register."
            actions={
              <Button variant="outlined" size="small" onClick={() => openScopedList('/houses', h.estateId, router)}>
                Manage configuration
              </Button>
            }
          >
            <Stack spacing={2}>
              <ConfigGroup
                title={`Fixed recurring lines (${h.fixedConfigs?.length ?? 0})`}
                empty="No fixed recurring billing lines configured."
                configs={h.fixedConfigs ?? []}
              />
              <Divider />
              <ConfigGroup
                title={`Metered utility lines (${h.meteredConfigs?.length ?? 0})`}
                empty="No metered utility lines configured."
                description="Charges are calculated from approved readings and the estate rate effective for the period."
                configs={h.meteredConfigs ?? []}
              />
              <Divider />
              <ConfigGroup
                title={`Manual utility lines (${h.manualConfigs?.length ?? 0})`}
                empty="No manual utility lines configured."
                description="Manual charges require owner/admin authorisation and are recorded with author and note."
                configs={h.manualConfigs ?? []}
              />
            </Stack>
          </WorkspaceCard>
        </Stack>
      )}

      {tab === 'Utilities & readings' && (
        <Stack spacing={2}>
          <WorkspaceCard
            title="Utility summary"
            description="Current-period WATER and ELECTRICITY charges plus reading status. OTHER charges are non-utility and shown separately."
            actions={
              <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                {canManage ? (
                  <ManualUtilityChargeButton
                    houseId={houseId}
                    defaultPeriod={utilitySummary?.period ?? totals?.period}
                    onDone={invalidateAfterUtilityAction}
                  />
                ) : null}
                {h.estate ? (
                  <Button size="small" variant="outlined" onClick={() => openWorkspace('estate', h.estate!._id, router)}>
                    Estate utility billing
                  </Button>
                ) : null}
              </Stack>
            }
          >
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', md: 'repeat(4, minmax(0, 1fr))' },
                gap: 1.5,
              }}
            >
              <MetricCard label={`Billed · ${utilitySummary?.period ?? UNAVAILABLE}`} value={formatMaybeCents(utilitySummary?.billedCents)} minWidth={0} />
              <MetricCard label={`Collected · ${utilitySummary?.period ?? UNAVAILABLE}`} value={formatMaybeCents(utilitySummary?.paidCents)} minWidth={0} />
              <MetricCard label={`Outstanding · ${utilitySummary?.period ?? UNAVAILABLE}`} value={formatMaybeCents(utilitySummary?.outstandingCents)} minWidth={0} />
              <MetricCard
                label="Readings"
                value={`${readingsSummary?.approved ?? 0} approved`}
                caveat={`${readingsSummary?.pending ?? 0} pending · ${readingsSummary?.rejected ?? 0} rejected`}
                minWidth={0}
              />
            </Box>
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: { xs: '1fr', lg: 'repeat(3, minmax(0, 1fr))' },
                gap: 1.5,
                mt: 1.5,
                alignItems: 'stretch',
              }}
            >
              <HouseUtilityTypeCard
                type="WATER"
                row={utilitySummary?.byType?.WATER}
                period={utilitySummary?.period ?? totals?.period ?? UNAVAILABLE}
                hasMeteredConfig={(h.meteredConfigs ?? []).some((c) => c.isActive !== false && c.chargeType === 'WATER')}
              />
              <HouseUtilityTypeCard
                type="ELECTRICITY"
                row={utilitySummary?.byType?.ELECTRICITY}
                period={utilitySummary?.period ?? totals?.period ?? UNAVAILABLE}
                hasMeteredConfig={(h.meteredConfigs ?? []).some((c) => c.isActive !== false && c.chargeType === 'ELECTRICITY')}
              />
              <HouseOtherChargesCard
                other={utilitySummary?.other}
                allPeriods={utilitySummary?.allPeriods?.other}
                period={utilitySummary?.period ?? totals?.period ?? UNAVAILABLE}
              />
            </Box>
            {utilitySummary?.allPeriods ? (
              <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 1 }}>
                All periods (WATER + ELECTRICITY): billed {formatCents(utilitySummary.allPeriods.billedCents)} · paid {formatCents(utilitySummary.allPeriods.paidCents)} · outstanding {formatCents(utilitySummary.allPeriods.outstandingCents)}.
              </Typography>
            ) : null}
            {outstandingReadings.length > 0 ? (
              <Stack spacing={1} sx={{ mt: 1.5 }}>
                {outstandingReadings.map((item, index) => (
                  <Alert key={`${item.utilityType}:${item.period}:${item.reason}:${index}`} severity={item.reason === 'MISSING_APPROVED_READING' ? 'warning' : 'info'}>
                    {item.utilityType} · {item.period} · {item.reason === 'MISSING_APPROVED_READING'
                      ? 'Missing approved reading for the current period.'
                      : `Pending approval${item.readingMilli != null ? ` (${formatMilliFixed(item.readingMilli)} ${utilityUnit(item.utilityType)})` : ''}.`}
                  </Alert>
                ))}
              </Stack>
            ) : null}
            <Alert severity="info" sx={{ mt: 1.5 }}>
              Metered charges use approved readings and the estate rate effective for the period. Pending readings do not affect bills until approved. Readings captured offline are saved as unapproved local submissions and are only sent to the server for validation when connectivity returns.
            </Alert>
          </WorkspaceCard>
          <UtilitiesReadingsCard houseId={houseId} estateId={h.estateId} canManage={canManage} />
        </Stack>
      )}

      {tab === 'Charges & history' && (
        <Stack spacing={2}>
          <WorkspaceCard
            title="Current period charges"
            description={`Charges dated ${totals?.period ?? 'this period'}. Attribution shows which tenancy each charge belongs to.`}
          >
            {(h.currentPeriodCharges ?? []).length === 0 ? (
              <WorkspaceEmpty>No charges for the current period. Generate them from the estate billing workspace.</WorkspaceEmpty>
            ) : (
              <Stack spacing={1.25} divider={<Divider flexItem />}>
                {h.currentPeriodCharges!.map((charge) => <ChargeDetail key={charge._id} charge={charge} />)}
              </Stack>
            )}
          </WorkspaceCard>

          <WorkspaceCard title={`Charge history (${h.charges?.length ?? 0})`} description="Most recent charges across all periods, newest first.">
            {(h.charges ?? []).length === 0 ? (
              <WorkspaceEmpty>No rent or utility charges recorded for this house.</WorkspaceEmpty>
            ) : (
              <TableContainer>
                <Table size="small" aria-label="House charge history">
                  <TableHead>
                    <TableRow>
                      <TableCell>Period</TableCell>
                      <TableCell>Charge</TableCell>
                      <TableCell>Attribution</TableCell>
                      <TableCell>Status</TableCell>
                      <TableCell align="right">Net due</TableCell>
                      <TableCell align="right">Paid</TableCell>
                      <TableCell align="right">Balance</TableCell>
                      <TableCell>Due date</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {h.charges!.map((charge) => (
                      <TableRow key={charge._id}>
                        <TableCell>{charge.period}</TableCell>
                        <TableCell>
                          <Typography variant="body2" fontWeight={600}>{charge.chargeType}</Typography>
                          <Typography variant="caption" color="text.secondary">
                            {charge.billingMethod}
                            {charge.utilityType ? ` ${charge.utilityType}` : ''}
                            {charge.billingMethod === 'METERED' && charge.consumptionMilli != null
                              ? ` · ${formatMilliFixed(charge.consumptionMilli)} ${charge.unitLabel ?? utilityUnit(charge.utilityType)}`
                              : ''}
                          </Typography>
                        </TableCell>
                        <TableCell>
                          <Chip
                            size="small"
                            variant="outlined"
                            label={ATTRIBUTION_LABELS[charge.attribution] || charge.attribution}
                            color={charge.attribution === 'CURRENT_TENANCY' ? 'primary' : charge.attribution === 'PREVIOUS_TENANCY' ? 'default' : 'warning'}
                          />
                        </TableCell>
                        <TableCell><WorkspaceStatusChip status={charge.status} /></TableCell>
                        <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{formatCents(charge.netDueCents)}</TableCell>
                        <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{formatCents(charge.amountPaidCents)}</TableCell>
                        <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{formatCents(charge.balanceCents)}</TableCell>
                        <TableCell sx={{ whiteSpace: 'nowrap' }}>{charge.dueDate ? dateFormat(charge.dueDate, 'DD MMM YYYY') : '—'}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            )}
          </WorkspaceCard>

          <WorkspaceCard title="Financial history by period" description="Monthly billed, paid and open balance for this house.">
            {(h.monthly ?? []).length === 0 ? (
              <WorkspaceEmpty>No monthly history yet.</WorkspaceEmpty>
            ) : (
              <TableContainer>
                <Table size="small" aria-label="House monthly financial history">
                  <TableHead>
                    <TableRow>
                      <TableCell>Period</TableCell>
                      <TableCell>Status</TableCell>
                      <TableCell align="right">Charges</TableCell>
                      <TableCell align="right">Billed</TableCell>
                      <TableCell align="right">Paid</TableCell>
                      <TableCell align="right">Outstanding</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {h.monthly!.map((row) => (
                      <TableRow key={row.period}>
                        <TableCell>{row.period}</TableCell>
                        <TableCell><WorkspaceStatusChip status={row.status} /></TableCell>
                        <TableCell align="right">{row.chargeCount}</TableCell>
                        <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{formatCents(row.billedCents)}</TableCell>
                        <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{formatCents(row.paidCents)}</TableCell>
                        <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{formatCents(row.outstandingCents)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            )}
          </WorkspaceCard>
        </Stack>
      )}

      {tab === 'Payments' && (
        <WorkspaceCard
          title={`Confirmed receipts (${h.payments?.length ?? 0})`}
          description="Confirmed receipts linked to this house. Reversed payments are excluded from receipts."
          actions={
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
              <Button size="small" variant="contained" onClick={() => openScopedList('/payments', h.estateId, router)}>
                Money In
              </Button>
              <Button size="small" variant="outlined" onClick={() => setTab('Activity')}>Activity</Button>
            </Stack>
          }
        >
          {(h.payments ?? []).length === 0 ? (
            <WorkspaceEmpty>No confirmed receipts recorded for this house.</WorkspaceEmpty>
          ) : (
            <TableContainer>
              <Table size="small" aria-label="House confirmed payments">
                <TableHead>
                  <TableRow>
                    <TableCell>Date</TableCell>
                    <TableCell>Tenant</TableCell>
                    <TableCell>Source</TableCell>
                    <TableCell>Status</TableCell>
                    <TableCell>Reference</TableCell>
                    <TableCell>Period</TableCell>
                    <TableCell align="right">Amount</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {h.payments!.map((payment) => (
                    <TableRow key={payment._id}>
                      <TableCell sx={{ whiteSpace: 'nowrap' }}>{dateFormat(payment.paymentDate, 'DD MMM YYYY')}</TableCell>
                      <TableCell>
                        {payment.tenantName || '—'}
                        {payment.isCurrentTenancy ? (
                          <Chip size="small" label="Current tenancy" variant="outlined" sx={{ ml: 1 }} />
                        ) : null}
                      </TableCell>
                      <TableCell><PaymentOriginChip origin={payment.origin as PaymentOrigin} /></TableCell>
                      <TableCell><PaymentStatusChip status={payment.status as PaymentStatus} /></TableCell>
                      <TableCell>{payment.paymentReference || payment.receiptReference || '—'}</TableCell>
                      <TableCell>{payment.period || '—'}</TableCell>
                      <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{formatCents(payment.amountCents)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </WorkspaceCard>
      )}

      {tab === 'Activity' && (
        <WorkspaceCard title="Recent activity" description="Audit events linked to this house and its tenancies.">
          {(h.activity ?? []).length === 0 ? (
            <WorkspaceEmpty>No recent activity.</WorkspaceEmpty>
          ) : (
            <Stack spacing={1.25} divider={<Divider flexItem />}>
              {h.activity!.map((event, index) => (
                <Box key={event._id ?? index}>
                  <Typography variant="body2" fontWeight={600}>{event.action.replaceAll('_', ' ')}</Typography>
                  {event.description ? (
                    <Typography variant="caption" color="text.secondary" component="div">{event.description}</Typography>
                  ) : null}
                  {event.createdAt ? (
                    <Typography variant="caption" color="text.secondary" component="div">
                      {dateFormat(event.createdAt, 'DD MMM YYYY HH:mm')}
                      {event.resource ? ` · ${event.resource}` : ''}
                    </Typography>
                  ) : null}
                </Box>
              ))}
            </Stack>
          )}
        </WorkspaceCard>
      )}
    </>
  );
}

function HouseUtilityTypeCard({
  type,
  row,
  period,
  hasMeteredConfig,
}: {
  type: 'WATER' | 'ELECTRICITY';
  row?: HouseUtilityTypeSummary;
  period: string;
  hasMeteredConfig: boolean;
}) {
  const unit = utilityUnit(type);
  const billed = row?.billedCents ?? 0;
  const paid = row?.paidCents ?? 0;
  const outstanding = row?.outstandingCents ?? 0;
  const chargeCount = row?.chargeCount ?? 0;
  const approved = row?.approvedReadings ?? 0;
  const pending = row?.pendingReadings ?? 0;
  const readingCount = row?.readingCount ?? 0;
  const hasActivity = chargeCount > 0 || readingCount > 0;

  return (
    <Box sx={{ p: 1.75, border: '1px solid', borderColor: 'divider', borderRadius: 2, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}>
      <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
        <Typography variant="subtitle2" component="h3" fontWeight={700}>{type}</Typography>
        <Chip size="small" label={unit} variant="outlined" />
        <Typography variant="caption" color="text.secondary">Utility · {period}</Typography>
      </Stack>
      <Typography variant="caption" color="text.secondary" component="div">
        {hasMeteredConfig
          ? `Metered ${type} billing line is active for this house.`
          : `No active METERED ${type} billing line for this house.`}
      </Typography>
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))' },
          gap: 0.75,
          p: 1.25,
          borderRadius: 1.5,
          bgcolor: '#F8FAFC',
          border: '1px solid',
          borderColor: 'divider',
        }}
      >
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="caption" color="text.secondary" component="div">Billed</Typography>
          <Typography variant="body2" fontWeight={700} sx={{ fontVariantNumeric: 'tabular-nums' }}>{formatCents(billed)}</Typography>
        </Box>
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="caption" color="text.secondary" component="div">Paid</Typography>
          <Typography variant="body2" fontWeight={700} sx={{ fontVariantNumeric: 'tabular-nums' }}>{formatCents(paid)}</Typography>
        </Box>
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="caption" color="text.secondary" component="div">Outstanding</Typography>
          <Typography variant="body2" fontWeight={700} color={outstanding > 0 ? 'warning.main' : 'text.primary'} sx={{ fontVariantNumeric: 'tabular-nums' }}>
            {formatCents(outstanding)}
          </Typography>
        </Box>
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="caption" color="text.secondary" component="div">Charges</Typography>
          <Typography variant="body2" fontWeight={700}>{chargeCount}</Typography>
        </Box>
      </Box>
      <Typography variant="caption" color="text.secondary" component="div">
        Readings: {readingCount > 0
          ? `${approved} approved · ${pending} pending`
          : `No ${type} readings recorded.`}
      </Typography>
      {readingCount > 0 && !hasMeteredConfig ? (
        <Alert severity="warning">
          No active METERED {type} billing line is configured for this house, so approved readings cannot be billed automatically.
        </Alert>
      ) : null}
      {pending > 0 ? (
        <Alert severity="info">
          {pending} {type} reading{pending === 1 ? '' : 's'} awaiting approval. Pending readings do not affect bills until approved.
        </Alert>
      ) : null}
      {!hasActivity ? (
        <Typography variant="caption" color="text.secondary" component="div">
          No {type} charges or readings recorded for {period}.
        </Typography>
      ) : null}
    </Box>
  );
}

function HouseOtherChargesCard({
  other,
  allPeriods,
  period,
}: {
  other?: HouseUtilityOtherSummary;
  allPeriods?: HouseUtilityOtherSummary;
  period: string;
}) {
  const billed = other?.billedCents ?? 0;
  const paid = other?.paidCents ?? 0;
  const outstanding = other?.outstandingCents ?? 0;
  const chargeCount = other?.chargeCount ?? 0;
  return (
    <Box sx={{ p: 1.75, border: '1px solid', borderColor: 'divider', borderRadius: 2, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}>
      <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
        <Typography variant="subtitle2" component="h3" fontWeight={700}>OTHER</Typography>
        <Chip size="small" label="Non-utility" variant="outlined" />
        <Typography variant="caption" color="text.secondary">Not water or electricity · {period}</Typography>
      </Stack>
      <Typography variant="caption" color="text.secondary" component="div">
        OTHER charges (such as litter or service fees) are kept separate from WATER and ELECTRICITY utility totals.
      </Typography>
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))' },
          gap: 0.75,
          p: 1.25,
          borderRadius: 1.5,
          bgcolor: '#F8FAFC',
          border: '1px solid',
          borderColor: 'divider',
        }}
      >
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="caption" color="text.secondary" component="div">Billed</Typography>
          <Typography variant="body2" fontWeight={700} sx={{ fontVariantNumeric: 'tabular-nums' }}>{formatCents(billed)}</Typography>
        </Box>
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="caption" color="text.secondary" component="div">Paid</Typography>
          <Typography variant="body2" fontWeight={700} sx={{ fontVariantNumeric: 'tabular-nums' }}>{formatCents(paid)}</Typography>
        </Box>
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="caption" color="text.secondary" component="div">Outstanding</Typography>
          <Typography variant="body2" fontWeight={700} color={outstanding > 0 ? 'warning.main' : 'text.primary'} sx={{ fontVariantNumeric: 'tabular-nums' }}>
            {formatCents(outstanding)}
          </Typography>
        </Box>
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="caption" color="text.secondary" component="div">Charges</Typography>
          <Typography variant="body2" fontWeight={700}>{chargeCount}</Typography>
        </Box>
      </Box>
      {chargeCount === 0 ? (
        <Typography variant="caption" color="text.secondary" component="div">
          No non-utility OTHER charges recorded for {period}.
        </Typography>
      ) : null}
      {allPeriods && allPeriods.chargeCount > 0 ? (
        <Typography variant="caption" color="text.secondary" component="div">
          All periods: billed {formatCents(allPeriods.billedCents)} · paid {formatCents(allPeriods.paidCents)} · outstanding {formatCents(allPeriods.outstandingCents)}.
        </Typography>
      ) : null}
    </Box>
  );
}

function DetailRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={2}>
      <Typography variant="body2" color="text.secondary">{label}</Typography>
      <Box sx={{ textAlign: 'right', minWidth: 0 }}>{typeof value === 'string' || typeof value === 'number' ? <Typography variant="body2" fontWeight={600}>{value}</Typography> : value}</Box>
    </Stack>
  );
}

function ConfigGroup({
  title,
  description,
  empty,
  configs,
}: {
  title: string;
  description?: string;
  empty: string;
  configs: HouseBillingConfig[];
}) {
  if (configs.length === 0) {
    return (
      <Box>
        <Typography variant="subtitle2" component="h3">{title}</Typography>
        {description ? <Typography variant="caption" color="text.secondary" component="div">{description}</Typography> : null}
        <WorkspaceEmpty>{empty}</WorkspaceEmpty>
      </Box>
    );
  }
  return (
    <Box>
      <Typography variant="subtitle2" component="h3" gutterBottom>{title}</Typography>
      {description ? <Typography variant="caption" color="text.secondary" component="div" sx={{ mb: 1 }}>{description}</Typography> : null}
      <Stack spacing={1} divider={<Divider flexItem />}>
        {configs.map((config) => {
          const method = config.billingMethod || 'FIXED';
          return (
            <Box key={config._id}>
              <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                <Typography variant="body2" fontWeight={600}>{config.chargeType}</Typography>
                <Chip size="small" label={method} variant="outlined" />
                {config.isActive === false ? <Chip size="small" label="Inactive" color="warning" variant="outlined" /> : null}
              </Stack>
              <Typography variant="caption" color="text.secondary" component="div">
                {METHOD_LABELS[method] || method}
                {method === 'FIXED' && typeof config.amountCents === 'number' ? ` · ${formatCents(config.amountCents)}` : ''}
                {config.unitLabel ? ` · Unit ${config.unitLabel}` : config.chargeType === 'WATER' || config.chargeType === 'ELECTRICITY' ? ` · Unit ${utilityUnit(config.chargeType)}` : ''}
                {config.dueDay != null ? ` · Due day ${config.dueDay}` : ''}
                {config.frequency ? ` · ${config.frequency}` : ''}
              </Typography>
              {config.description ? (
                <Typography variant="caption" color="text.secondary" component="div">{config.description}</Typography>
              ) : null}
              {config.effectiveFrom || config.effectiveTo ? (
                <Typography variant="caption" color="text.secondary" component="div">
                  Effective {config.effectiveFrom ? dateFormat(config.effectiveFrom, 'DD MMM YYYY') : 'start'}
                  {' '}to {config.effectiveTo ? dateFormat(config.effectiveTo, 'DD MMM YYYY') : 'open-ended'}
                </Typography>
              ) : null}
            </Box>
          );
        })}
      </Stack>
    </Box>
  );
}

function ChargeDetail({ charge }: { charge: HouseChargeRow }) {
  return (
    <Box>
      <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
        <Typography variant="body2" fontWeight={600}>{charge.chargeType}</Typography>
        <WorkspaceStatusChip status={charge.status} />
        <Chip
          size="small"
          variant="outlined"
          label={ATTRIBUTION_LABELS[charge.attribution] || charge.attribution}
          color={charge.attribution === 'CURRENT_TENANCY' ? 'primary' : charge.attribution === 'PREVIOUS_TENANCY' ? 'default' : 'warning'}
        />
      </Stack>
      {charge.description ? (
        <Typography variant="caption" color="text.secondary" component="div">{charge.description}</Typography>
      ) : null}
      <Typography variant="body2" color="text.secondary" component="div" sx={{ mt: 0.25 }}>
        Due {formatCents(charge.amountDueCents)}
        {charge.adjustmentCents ? ` · Adjustments ${formatCents(charge.adjustmentCents)}` : ''}
        {' '}· Net {formatCents(charge.netDueCents)} · Paid {formatCents(charge.amountPaidCents)} · Balance {formatCents(charge.balanceCents)}
        {charge.dueDate ? ` · Due date ${dateFormat(charge.dueDate, 'DD MMM YYYY')}` : ''}
      </Typography>
      <Typography variant="caption" color="text.secondary" component="div">
        Method: {charge.billingMethod}
        {charge.billingMethod === 'METERED' && charge.consumptionMilli != null
          ? ` · Consumption ${formatMilliFixed(charge.consumptionMilli)} ${charge.unitLabel ?? utilityUnit(charge.utilityType)}`
          : ''}
        {charge.billingMethod === 'METERED' && charge.rateMilliCentsPerUnit != null
          ? ` · Rate ${formatRatePerUnit(charge.rateMilliCentsPerUnit)}${charge.rateEffectiveFromPeriod ? ` (from ${charge.rateEffectiveFromPeriod}${charge.rateVersion ? `, v${charge.rateVersion}` : ''})` : ''}`
          : ''}
        {charge.tenancyId ? '' : ' · No tenancy attributed'}
      </Typography>
    </Box>
  );
}
