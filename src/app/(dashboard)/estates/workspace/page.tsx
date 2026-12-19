'use client';

// Estate operations hub. All inventory, occupancy, collection, utility and
// activity figures come from GET /estates/:id/workspace; the page never
// recomputes balances or infers trims from raw rows.

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  Box,
  Button,
  Card,
  Chip,
  Divider,
  MenuItem,
  Select,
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
  TextField,
  Typography,
} from '@mui/material';
import { ArrowLeft, Building2, Home, LogIn, LogOut, Users } from 'lucide-react';
import { PageHeader } from '@/components/layout/page-header';
import { FreshnessBadge } from '@/components/data-display/freshness-badge';
import { KpiCard } from '@/components/data-display/kpi-card';
import { PaymentOriginChip, PaymentStatusChip } from '@/components/data-display/status-chip';
import { estatesApi, type EstateActivityRow, type EstateInventoryHouse, type EstateUtilityTypeSummary } from '@/lib/api/estates';
import { billingApi } from '@/lib/api/billing';
import { formatCents, formatMaybeNumber } from '@/lib/formatting/currency';
import { dateFormat } from '@/lib/dates/period';
import { apiErrorMessage } from '@/lib/api/client';
import { useCachedQuery } from '@/hooks/use-cached-query';
import { useSession } from '@/features/auth/session-context';
import { identityKeyFromUser } from '@/lib/session/local-session-marker';
import { permissions } from '@/lib/permissions/permissions';
import { useConnectivity } from '@/lib/sync/connectivity';
import { openWorkspace, openScopedList, readWorkspaceId } from '@/lib/navigation/workspace';
import { EstateUtilityBillingPanel, UtilityRatesCard } from '@/features/utilities/utility-billing-panel';
import { formatRatePerUnit, formatMilliFixed, utilityUnit } from '@/features/utilities/utility-format';
import { billingSmsModeLabel } from '@/features/sms/sms-v2';
import { WorkspaceCard, WorkspaceEmpty, WorkspaceInsights, WorkspaceStatusChip } from '@/features/workspaces/workspace-ui';
import {
  HOUSE_FILTERS,
  estateWorkspaceCacheKey,
  filterInventoryHouses,
  normalizeEstateInventory,
  type InventoryHouseFilter,
} from '@/features/estates/estate-inventory';

const TABS = ['Overview', 'Houses', 'Tenants', 'Utilities', 'Payments', 'Billing', 'SMS', 'Activity'] as const;
type EstateTab = (typeof TABS)[number];

const ACTIVITY_LABELS: Record<string, string> = {
  HOUSE_CREATED: 'House created',
  HOUSE_UPDATED: 'House updated',
  TENANT_CREATED: 'Tenant created',
  TENANT_UPDATED: 'Tenant updated',
  TENANCY_STARTED: 'Tenancy started (move in)',
  TENANCY_ENDED: 'Tenancy ended (move out)',
  PAYMENT_RECORDED: 'Payment recorded',
  PAYMENT_ALLOCATED: 'Payment allocated to charge',
  BILL_GENERATED: 'Period charges generated',
  BILLING_CONFIGURATION_CHANGED: 'Billing configuration changed',
  UTILITY_READING_RECORDED: 'Utility reading recorded',
  UTILITY_READING_APPROVED: 'Utility reading approved',
  UTILITY_READING_REJECTED: 'Utility reading rejected',
  UTILITY_RATE_RECORDED: 'Utility rate recorded',
  STATEMENT_ISSUED: 'Billing statement issued',
  STATEMENT_REVISED: 'Billing statement revised',
  CHARGE_ADJUSTED: 'Charge adjustment posted',
  TENANT_SMS_PREFERENCE_UPDATED: 'Tenant SMS preference updated',
  SMS_SENT: 'SMS sent',
  SMS_FAILED: 'SMS delivery failed',
  SMS_BROADCAST_CREATED: 'SMS broadcast created',
  G5_LINK_CREATED: 'M-PESA link created',
  G5_LINK_SMS_BLOCKED: 'M-PESA link SMS blocked',
  MPESA_MERCHANT_ESTATE_MAPPED: 'M-PESA merchant mapped to estate',
  BANK_ACCOUNT_CONNECTED: 'Bank account connected',
  DEPOSIT_REQUIRED: 'Deposit recorded as required',
  DEPOSIT_RECEIVED: 'Deposit received',
};

function activityLabel(action: string): string {
  if (ACTIVITY_LABELS[action]) return ACTIVITY_LABELS[action];
  const spaced = action.replaceAll('_', ' ').toLowerCase();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

function activityTargets(event: EstateActivityRow): Array<{ kind: 'house' | 'tenant'; id: string; label: string }> {
  const meta = event.metadata ?? {};
  const metaHouseId = typeof meta.houseId === 'string' ? meta.houseId : null;
  const metaTenantId = typeof meta.tenantId === 'string' ? meta.tenantId : null;
  const targets: Array<{ kind: 'house' | 'tenant'; id: string; label: string }> = [];
  if (metaTenantId) targets.push({ kind: 'tenant', id: metaTenantId, label: 'Tenant workspace' });
  if (metaHouseId) targets.push({ kind: 'house', id: metaHouseId, label: 'House workspace' });
  if (targets.length === 0) {
    if (event.resource === 'Tenant' && event.resourceId) {
      targets.push({ kind: 'tenant', id: event.resourceId, label: 'Tenant workspace' });
    } else if (event.resource === 'House' && event.resourceId) {
      targets.push({ kind: 'house', id: event.resourceId, label: 'House workspace' });
    }
  }
  return targets;
}

function activityMetaItems(event: EstateActivityRow): string[] {
  const meta = event.metadata ?? {};
  const items: string[] = [];
  const text = (label: string, key: string) => {
    const value = meta[key];
    if (typeof value === 'string' && value && !/^[a-f0-9]{24}$/i.test(value)) items.push(`${label}: ${value}`);
    else if (typeof value === 'number') items.push(`${label}: ${value}`);
  };
  const cents = (label: string, key: string) => {
    const value = meta[key];
    if (typeof value === 'number' && Number.isFinite(value)) items.push(`${label}: ${formatCents(value)}`);
  };
  text('Period', 'period');
  text('Utility', 'utilityType');
  text('Kind', 'kind');
  text('Type', 'type');
  text('Tender', 'tenderMethod');
  text('Payment date', 'paymentDate');
  text('Charge type', 'chargeType');
  text('Direction', 'direction');
  text('Reason', 'reasonCode');
  if (typeof meta.reason === 'string' && meta.reason) items.push(`Reason: ${meta.reason}`);
  if (typeof meta.revision === 'number') items.push(`Revision: ${meta.revision}`);
  if (typeof meta.readingMilli === 'number' && Number.isFinite(meta.readingMilli)) {
    const unit = utilityUnit(typeof meta.utilityType === 'string' ? meta.utilityType : null);
    items.push(`Reading: ${formatMilliFixed(meta.readingMilli)} ${unit}`);
  }
  cents('Amount', 'amountCents');
  cents('Net due', 'netDueCents');
  cents('Balance', 'balanceCents');
  cents('Credit applied', 'creditAppliedCents');
  cents('Receipt applied', 'receiptAppliedCents');
  cents('New credit', 'newCreditCents');
  if (typeof meta.created === 'number') items.push(`Charges created: ${meta.created}`);
  if (typeof meta.eligibleTenancies === 'number') items.push(`Eligible tenancies: ${meta.eligibleTenancies}`);
  if (typeof meta.closeReason === 'string' && meta.closeReason) items.push(`Close reason: ${meta.closeReason}`);
  return items;
}

export default function EstateWorkspacePage() {
  const router = useRouter();
  const { user } = useSession();
  const identity = user ? identityKeyFromUser(user) : 'anon';
  const canManage = user ? permissions.canManageEstates(user.role) : false;
  const [estateId, setEstateId] = useState('');
  const [tab, setTab] = useState<EstateTab>('Overview');
  const [houseFilter, setHouseFilter] = useState<InventoryHouseFilter>('All');
  const [typeFilter, setTypeFilter] = useState('all');
  const [houseSearch, setHouseSearch] = useState('');

  useEffect(() => {
    const id = readWorkspaceId('estate');
    if (id) setEstateId(id);
  }, []);

  const { data: workspace, isLoading, error, freshness, cachedAt } = useCachedQuery(
    estateWorkspaceCacheKey(identity, estateId),
    ['estate-workspace', estateId],
    () => estatesApi.workspace(estateId),
    { enabled: Boolean(estateId) }
  );

  const inventoryHouses = useMemo(
    () => normalizeEstateInventory(workspace?.inventory).houses,
    [workspace?.inventory]
  );
  const houseTypeNames = useMemo(
    () => [...new Set(inventoryHouses.map((h) => h.houseTypeName || 'Unclassified'))].sort((a, b) => a.localeCompare(b)),
    [inventoryHouses]
  );
  const filteredHouses = useMemo(
    () => filterInventoryHouses(inventoryHouses, { filter: houseFilter, typeFilter, search: houseSearch }),
    [inventoryHouses, houseFilter, typeFilter, houseSearch]
  );

  if (!estateId) {
    return (
      <Alert severity="info">
        No estate selected.
        <Button component={Link} href="/estates" size="small" sx={{ ml: 2 }}>Back to estates</Button>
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
  if (error || !workspace) {
    return (
      <Alert severity="error" role="alert">
        {apiErrorMessage(error, 'Unable to load estate workspace.')}
        <Button component={Link} href="/estates" size="small" sx={{ ml: 2 }}>Back</Button>
      </Alert>
    );
  }

  const { estate, metrics, insights, utilities } = workspace;
  const rawInventory = workspace.inventory;
  const hasInventory = Boolean(rawInventory);
  const occupancy = workspace.occupancy ?? {
    activeHouses: metrics.houseCount,
    occupiedHouses: metrics.occupiedHouses,
    vacantHouses: metrics.vacantHouses,
    inactiveHouses: rawInventory?.inactiveHouses ?? 0,
    occupancyRatePercent: metrics.occupancyRatePercent ?? null,
  };
  const inventory = normalizeEstateInventory(rawInventory, {
    activeHouses: occupancy.activeHouses,
    inactiveHouses: occupancy.inactiveHouses,
    occupiedHouses: occupancy.occupiedHouses,
    vacantHouses: occupancy.vacantHouses,
    unclassifiedHouses: metrics.unclassifiedHouses,
  });
  const collections = workspace.collections ?? {
    period: workspace.period,
    billedCents: metrics.currentPeriodBilledCents,
    collectedCents: metrics.currentPeriodCollectedCents,
    outstandingCents: metrics.currentPeriodOutstandingCents,
    openOutstandingCents: metrics.openOutstandingCents,
    overdueOpenCents: metrics.overdueOpenCents ?? 0,
    collectionRatePercent: metrics.collectionRatePercent ?? null,
  };

  const ratePercent = (value: number | null | undefined) =>
    typeof value === 'number' && Number.isFinite(value) ? `${value}%` : 'Not available';

  return (
    <>
      <PageHeader
        title={estate.name}
        description={[estate.address, estate.currency || 'KES', estate.isActive === false ? 'Inactive estate' : 'Active estate'].filter(Boolean).join(' · ')}
        actions={
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
            {canManage ? (
              <Button variant="contained" size="small" onClick={() => setTab('Billing')}>
                Billing tools
              </Button>
            ) : null}
            <Button component={Link} href="/estates" startIcon={<ArrowLeft size={16} />} variant="outlined" size="small">
              All estates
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
          label="Active houses"
          value={formatMaybeNumber(occupancy.activeHouses)}
          note={`${occupancy.occupiedHouses} occupied · ${occupancy.vacantHouses} vacant`}
          icon={<Home size={16} />}
        />
        <KpiCard
          label="Occupancy rate"
          value={ratePercent(occupancy.occupancyRatePercent)}
          note={inventory ? `${inventory.inactiveHouses} inactive · ${inventory.unclassifiedHouses} unclassified` : undefined}
          icon={<Building2 size={16} />}
          accent="success"
        />
        <KpiCard
          label={`Billed · ${workspace.period}`}
          value={formatCents(collections.billedCents)}
          note={`Collected ${formatCents(collections.collectedCents)} · ${ratePercent(collections.collectionRatePercent)} collected`}
        />
        <KpiCard
          label={`Outstanding · ${workspace.period}`}
          value={formatCents(collections.outstandingCents)}
          note={`All periods: open charges ${formatCents(collections.openOutstandingCents)}`}
          accent={collections.outstandingCents > 0 ? 'warning' : 'success'}
        />
        <KpiCard label="Open charges (all periods)" value={formatCents(metrics.openOutstandingCents)} />
        <KpiCard
          label="Overdue open charges"
          value={formatCents(collections.overdueOpenCents)}
          accent={collections.overdueOpenCents > 0 ? 'error' : 'neutral'}
        />
        <KpiCard label="Active tenants" value={formatMaybeNumber(metrics.tenantCount)} icon={<Users size={16} />} />
        <KpiCard
          label={`Utility outstanding · ${utilities?.period ?? workspace.period}`}
          value={formatCents(utilities?.outstandingCents ?? 0)}
          note={`${utilities?.pendingReadings ?? 0} reading(s) awaiting approval`}
        />
      </Box>

      <Tabs
        value={tab}
        onChange={(_, value: EstateTab) => setTab(value)}
        sx={{ mb: 2, borderBottom: '1px solid', borderColor: 'divider' }}
        variant="scrollable"
        aria-label="Estate workspace sections"
      >
        {TABS.map((label) => <Tab key={label} value={label} label={label} />)}
      </Tabs>

      {tab === 'Overview' && (
        <Stack spacing={2}>
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: { xs: '1fr', lg: 'minmax(0, 1.15fr) minmax(0, 1fr)' },
              gap: 2,
              alignItems: 'start',
            }}
          >
            <WorkspaceInsights insights={insights} />
            <WorkspaceCard title="Estate configuration" description="Identity and billing defaults owned by the backend.">
              <Stack spacing={1} divider={<Divider flexItem />}>
                <ConfigLine label="Address" value={estate.address || 'Not set'} />
                <ConfigLine label="Currency" value={estate.currency || 'KES'} />
                <ConfigLine label="Default due day" value={estate.defaultDueDay != null ? String(estate.defaultDueDay) : 'Not available'} />
                <ConfigLine label="Billing SMS mode" value={billingSmsModeLabel(estate.billingSmsMode)} />
                <ConfigLine label="Statement template version" value={estate.billingSmsTemplateVersion || 'Not set'} />
                <ConfigLine label="Current billing period" value={workspace.period} />
              </Stack>
              <Stack direction="row" spacing={1} sx={{ mt: 2 }} flexWrap="wrap" useFlexGap>
                {canManage ? (
                  <Button variant="outlined" size="small" onClick={() => openScopedList('/houses', estateId, router)}>House setup</Button>
                ) : null}
                <Button variant="outlined" size="small" onClick={() => openScopedList('/payments', estateId, router)}>
                  Estate receipts
                </Button>
                <Button variant="outlined" size="small" onClick={() => openScopedList('/reports', estateId, router)}>
                  Estate reports
                </Button>
              </Stack>
            </WorkspaceCard>
          </Box>

          <WorkspaceCard title="Occupancy & collections" description="Separates estate capacity from current-period charges and open balances.">
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', md: 'repeat(4, minmax(0, 1fr))' },
                gap: 1.5,
              }}
            >
              <FactTile label="Total houses" value={formatMaybeNumber(inventory?.totalHouses)} hint={`${inventory?.activeHouses ?? 0} active`} />
              <FactTile label="Occupied / vacant" value={`${occupancy.occupiedHouses} / ${occupancy.vacantHouses}`} hint="Active houses only" />
              <FactTile label="Inactive houses" value={formatMaybeNumber(occupancy.inactiveHouses)} hint="Not billable or occupiable" />
              <FactTile label="Unclassified houses" value={formatMaybeNumber(inventory?.unclassifiedHouses)} hint="No house type assigned" />
              <FactTile label="Period billed" value={formatCents(collections.billedCents)} hint={workspace.period} />
              <FactTile label="Period collected" value={formatCents(collections.collectedCents)} hint={`${ratePercent(collections.collectionRatePercent)} of billed`} />
              <FactTile label="Period outstanding" value={formatCents(collections.outstandingCents)} hint="On this period's charges" />
              <FactTile label="Open charges (all periods)" value={formatCents(collections.openOutstandingCents)} hint={`Overdue ${formatCents(collections.overdueOpenCents)}`} />
            </Box>
            {(workspace.chargeBreakdown ?? []).length > 0 ? (
              <Box sx={{ mt: 2 }}>
                <Typography variant="subtitle2" component="h3" gutterBottom>
                  What {workspace.period} billed and outstanding include
                </Typography>
                <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 0, mb: 1, lineHeight: 1.5 }}>
                  Charge composition by authoritative charge type. RENT, WATER, ELECTRICITY and OTHER are shown separately;
                  only WATER and ELECTRICITY count as utilities.
                </Typography>
                <TableContainer>
                  <Table size="small" aria-label="Current period charge composition">
                    <TableHead>
                      <TableRow>
                        <TableCell>Charge type</TableCell>
                        <TableCell align="right">Charges</TableCell>
                        <TableCell align="right">Billed</TableCell>
                        <TableCell align="right">Paid</TableCell>
                        <TableCell align="right">Outstanding</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {workspace.chargeBreakdown!.map((row) => (
                        <TableRow key={row.chargeType}>
                          <TableCell>
                            <Typography variant="body2" fontWeight={600}>{row.chargeType}</Typography>
                            {row.chargeType === 'OTHER' ? (
                              <Typography variant="caption" color="text.secondary" component="div">Non-utility charge</Typography>
                            ) : null}
                          </TableCell>
                          <TableCell align="right">{row.chargeCount}</TableCell>
                          <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{formatCents(row.billedCents)}</TableCell>
                          <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{formatCents(row.paidCents)}</TableCell>
                          <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{formatCents(row.outstandingCents)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>
              </Box>
            ) : null}
          </WorkspaceCard>

          <WorkspaceCard title="Houses by type" description="Counts and period collections grouped by house type.">
            {(workspace.byHouseType ?? []).length === 0 ? (
              <WorkspaceEmpty>No house type breakdown available.</WorkspaceEmpty>
            ) : (
              <Stack spacing={1} divider={<Divider flexItem />}>
                {workspace.byHouseType!.map((row) => (
                  <Stack
                    key={`${row.houseTypeId ?? 'none'}:${row.name}`}
                    direction={{ xs: 'column', sm: 'row' }}
                    justifyContent="space-between"
                    alignItems={{ sm: 'center' }}
                    spacing={1}
                  >
                    <Box sx={{ minWidth: 0 }}>
                      <Typography
                        fontWeight={600}
                        component={row.houseTypeId ? 'button' : 'span'}
                        sx={row.houseTypeId ? {
                          background: 'none',
                          border: 0,
                          p: 0,
                          cursor: 'pointer',
                          color: 'primary.main',
                          font: 'inherit',
                          textAlign: 'left',
                        } : undefined}
                        onClick={() => row.houseTypeId && openWorkspace('houseType', row.houseTypeId, router)}
                      >
                        {row.name}
                      </Typography>
                      <Typography variant="caption" color="text.secondary" component="div">
                        {row.houseCount} house(s) · {row.occupied} occupied · {row.vacant} vacant
                      </Typography>
                    </Box>
                    <Typography variant="body2" color="text.secondary" sx={{ whiteSpace: 'nowrap' }}>
                      Billed {formatCents(row.billedCents)} · Collected {formatCents(row.collectedCents)} · Open {formatCents(row.outstandingCents)}
                    </Typography>
                  </Stack>
                ))}
              </Stack>
            )}
          </WorkspaceCard>
        </Stack>
      )}

      {tab === 'Houses' && (
        <Stack spacing={2}>
          <WorkspaceCard
            title={hasInventory ? `Inventory (${filteredHouses.length} of ${inventory.totalHouses})` : 'Inventory unavailable'}
            description="Every house on the estate, including inactive houses. Occupancy and open balances are server-reported."
            actions={
              <Button variant="outlined" size="small" onClick={() => openScopedList('/houses', estateId, router)}>
                Manage houses
              </Button>
            }
          >
            <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.25} sx={{ mb: 1.75 }} flexWrap="wrap" useFlexGap>
              <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
                {HOUSE_FILTERS.map((filter) => (
                  <Chip
                    key={filter}
                    label={filter}
                    size="small"
                    clickable
                    color={houseFilter === filter ? 'primary' : 'default'}
                    variant={houseFilter === filter ? 'filled' : 'outlined'}
                    onClick={() => setHouseFilter(filter)}
                  />
                ))}
              </Stack>
              <Select
                size="small"
                displayEmpty
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                inputProps={{ 'aria-label': 'Filter houses by type' }}
                sx={{ minWidth: 170 }}
              >
                <MenuItem value="all">All house types</MenuItem>
                {houseTypeNames.map((name) => (
                  <MenuItem key={name} value={name}>{name}</MenuItem>
                ))}
              </Select>
              <TextField
                size="small"
                placeholder="Search house, tenant or type"
                value={houseSearch}
                onChange={(e) => setHouseSearch(e.target.value)}
                inputProps={{ 'aria-label': 'Search estate houses' }}
                sx={{ minWidth: 220, flex: { md: 1 } }}
              />
            </Stack>
            {!hasInventory ? (
              <Alert severity="warning" sx={{ mb: 1.5 }}>
                This workspace snapshot did not include the house inventory. Refresh to load every house, including inactive houses.
              </Alert>
            ) : inventory.houses.length < inventory.totalHouses ? (
              <Alert severity="info" sx={{ mb: 1.5 }}>
                Showing the first {inventory.houses.length} of {inventory.totalHouses} houses. Use the houses list for the complete register.
              </Alert>
            ) : null}
            {filteredHouses.length === 0 ? (
              <WorkspaceEmpty>{hasInventory ? 'No houses match these filters.' : 'No house inventory rows are available in this snapshot.'}</WorkspaceEmpty>
            ) : (
              <TableContainer>
                <Table size="small" aria-label="Estate house inventory">
                  <TableHead>
                    <TableRow>
                      <TableCell>House</TableCell>
                      <TableCell>Type</TableCell>
                      <TableCell>Occupancy</TableCell>
                      <TableCell>Tenant</TableCell>
                      <TableCell align="right">Period outstanding</TableCell>
                      <TableCell align="right">Action</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {filteredHouses.map((house) => (
                      <InventoryRow
                        key={house._id}
                        house={house}
                        onOpen={() => openWorkspace('house', house._id, router)}
                        onOpenTenant={house.tenantId ? () => openWorkspace('tenant', house.tenantId!, router) : undefined}
                      />
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            )}
          </WorkspaceCard>
        </Stack>
      )}

      {tab === 'Tenants' && (
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', lg: 'minmax(0, 1.25fr) minmax(0, 1fr)' },
            gap: 2,
            alignItems: 'start',
          }}
        >
          <WorkspaceCard
            title={`Active tenants (${workspace.tenants?.length ?? 0})`}
            description="Active tenant records linked to this estate."
            actions={
              <Button variant="outlined" size="small" onClick={() => openScopedList('/tenants', estateId, router)}>
                Estate tenants
              </Button>
            }
          >
            {(workspace.tenants ?? []).length === 0 ? (
              <WorkspaceEmpty>No active tenants in this estate.</WorkspaceEmpty>
            ) : (
              <Stack spacing={1} divider={<Divider flexItem />}>
                {workspace.tenants!.map((tenant) => (
                  <Stack key={tenant._id} direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
                    <Box sx={{ minWidth: 0 }}>
                      <Typography
                        component="button"
                        onClick={() => openWorkspace('tenant', tenant._id, router)}
                        sx={{ fontWeight: 600, background: 'none', border: 0, p: 0, cursor: 'pointer', color: 'primary.main', font: 'inherit', textAlign: 'left' }}
                      >
                        {tenant.name}
                      </Typography>
                      <Typography variant="caption" color="text.secondary" component="div">
                        {[tenant.phone || 'No phone', tenant.houseNumber ? `House ${tenant.houseNumber}` : 'No house linked', tenant.moveInDate ? `Moved in ${dateFormat(tenant.moveInDate, 'DD MMM YYYY')}` : null].filter(Boolean).join(' · ')}
                      </Typography>
                    </Box>
                    <WorkspaceStatusChip status={tenant.status} />
                  </Stack>
                ))}
              </Stack>
            )}
          </WorkspaceCard>
          <WorkspaceCard title="Recent movements" description="Latest move-in and move-out events from tenancy records.">
            {(workspace.movements ?? []).length === 0 ? (
              <WorkspaceEmpty>No tenancy movements recorded.</WorkspaceEmpty>
            ) : (
              <Stack spacing={1.25} divider={<Divider flexItem />}>
                {workspace.movements!.map((movement) => {
                  const moveIn = movement.type === 'MOVE_IN';
                  const Icon = moveIn ? LogIn : LogOut;
                  return (
                    <Box key={movement.id} sx={{ display: 'flex', gap: 1.25, alignItems: 'flex-start' }}>
                      <Box sx={{ color: moveIn ? 'success.main' : 'warning.main', display: 'flex', pt: 0.25 }} aria-hidden="true">
                        <Icon size={16} />
                      </Box>
                      <Box sx={{ minWidth: 0, flex: 1 }}>
                        <Typography variant="body2" fontWeight={600}>
                          {moveIn ? 'Move in' : 'Move out'} · {movement.tenantName} → House {movement.houseNumber}
                        </Typography>
                        <Typography variant="caption" color="text.secondary" component="div">
                          {dateFormat(movement.occurredAt, 'DD MMM YYYY')} · {movement.status}
                          {movement.closeReason ? ` · ${movement.closeReason}` : ''}
                        </Typography>
                      </Box>
                    </Box>
                  );
                })}
              </Stack>
            )}
          </WorkspaceCard>
        </Box>
      )}

      {tab === 'Utilities' && (
        <Stack spacing={2}>
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', md: 'repeat(4, minmax(0, 1fr))' },
              gap: 1.5,
            }}
          >
            <KpiCard label={`Utility billed · ${utilities?.period ?? workspace.period}`} value={formatCents(utilities?.billedCents ?? 0)} />
            <KpiCard label={`Utility collected · ${utilities?.period ?? workspace.period}`} value={formatCents(utilities?.paidCents ?? 0)} accent="success" />
            <KpiCard
              label={`Utility outstanding · ${utilities?.period ?? workspace.period}`}
              value={formatCents(utilities?.outstandingCents ?? 0)}
              accent={(utilities?.outstandingCents ?? 0) > 0 ? 'warning' : 'success'}
            />
            <KpiCard
              label="Readings status"
              value={`${utilities?.approvedReadings ?? 0} approved`}
              note={`${utilities?.pendingReadings ?? 0} pending · ${utilities?.rejectedReadings ?? 0} rejected`}
              accent={(utilities?.pendingReadings ?? 0) > 0 ? 'warning' : 'neutral'}
            />
          </Box>
          <Alert severity="info">
            Only WATER and ELECTRICITY charges are utilities. OTHER charges (for example litter or service fees) are
            non-utility charges and are kept separate from utility totals. Readings awaiting approval do not affect bills
            until approved.
          </Alert>
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: { xs: '1fr', lg: 'repeat(3, minmax(0, 1fr))' },
              gap: 1.5,
              alignItems: 'stretch',
            }}
          >
            <EstateUtilityTypeCard
              type="WATER"
              row={utilities?.byType?.WATER}
              period={utilities?.period ?? workspace.period}
            />
            <EstateUtilityTypeCard
              type="ELECTRICITY"
              row={utilities?.byType?.ELECTRICITY}
              period={utilities?.period ?? workspace.period}
            />
            <EstateOtherChargesCard other={utilities?.other} period={utilities?.period ?? workspace.period} />
          </Box>
          <WorkspaceCard
            title="Rates & utility billing"
            description="WATER and ELECTRICITY rates are effective-dated and configured separately. Metered and manual charges are generated from the billing workspace."
            actions={
              <Button variant="outlined" size="small" onClick={() => setTab('Billing')}>
                Open billing tools
              </Button>
            }
          >
            {(utilities?.rates ?? []).length === 0 ? (
              <WorkspaceEmpty>
                No utility rates configured for this estate. WATER and ELECTRICITY rates must be configured separately
                before metered charges can be finalized.
              </WorkspaceEmpty>
            ) : (
              <TableContainer>
                <Table size="small" aria-label="Estate utility rates">
                  <TableHead>
                    <TableRow>
                      <TableCell>Utility</TableCell>
                      <TableCell align="right">Rate</TableCell>
                      <TableCell align="right">Unit</TableCell>
                      <TableCell>Effective from</TableCell>
                      <TableCell align="right">Version</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {utilities!.rates.map((rate) => (
                      <TableRow key={rate._id}>
                        <TableCell>{rate.utilityType}</TableCell>
                        <TableCell align="right">{formatRatePerUnit(rate.rateMilliCentsPerUnit)}</TableCell>
                        <TableCell align="right">{utilityUnit(rate.utilityType)}</TableCell>
                        <TableCell>{rate.effectiveFromPeriod}</TableCell>
                        <TableCell align="right">v{rate.version}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            )}
          </WorkspaceCard>
          <WorkspaceCard title="Recent utility readings" description="Pending, approved and rejected readings across estate houses.">
            {(utilities?.readings ?? []).length === 0 ? (
              <WorkspaceEmpty>No utility readings recorded.</WorkspaceEmpty>
            ) : (
              <TableContainer>
                <Table size="small" aria-label="Recent estate utility readings">
                  <TableHead>
                    <TableRow>
                      <TableCell>Period</TableCell>
                      <TableCell>House</TableCell>
                      <TableCell>Tenant</TableCell>
                      <TableCell>Utility</TableCell>
                      <TableCell>Kind</TableCell>
                      <TableCell align="right">Reading</TableCell>
                      <TableCell align="right">Previous</TableCell>
                      <TableCell align="right">Consumption</TableCell>
                      <TableCell>Status</TableCell>
                      <TableCell>Recorded</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {utilities!.readings.map((reading) => (
                      <TableRow key={reading._id}>
                        <TableCell>{reading.period}</TableCell>
                        <TableCell>
                          <Typography
                            component="button"
                            onClick={() => openWorkspace('house', reading.houseId, router)}
                            sx={{ fontWeight: 600, background: 'none', border: 0, p: 0, cursor: 'pointer', color: 'primary.main', font: 'inherit' }}
                          >
                            {reading.houseNumber ? `House ${reading.houseNumber}` : 'House'}
                          </Typography>
                        </TableCell>
                        <TableCell>{reading.tenantName || '—'}</TableCell>
                        <TableCell>{reading.utilityType}</TableCell>
                        <TableCell>{reading.kind}</TableCell>
                        <TableCell align="right">{formatMilliFixed(reading.readingMilli)} {utilityUnit(reading.utilityType)}</TableCell>
                        <TableCell align="right">
                          {reading.previousReadingMilli != null ? `${formatMilliFixed(reading.previousReadingMilli)} ${utilityUnit(reading.utilityType)}` : '—'}
                        </TableCell>
                        <TableCell align="right">
                          {reading.consumptionMilli != null ? `${formatMilliFixed(reading.consumptionMilli)} ${utilityUnit(reading.utilityType)}` : '—'}
                        </TableCell>
                        <TableCell><WorkspaceStatusChip status={reading.status} /></TableCell>
                        <TableCell sx={{ whiteSpace: 'nowrap' }}>
                          {dateFormat(reading.readingAt ?? reading.createdAt, 'DD MMM YYYY')}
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

      {tab === 'Payments' && (
        <WorkspaceCard
          title="Recent confirmed receipts"
          description="Latest confirmed receipts received against this estate. Each receipt is shown once at gross amount."
          actions={
            <Stack direction="row" spacing={1}>
              <Button variant="contained" size="small" onClick={() => openScopedList('/payments', estateId, router)}>
                Open Money In
              </Button>
              <Button variant="outlined" size="small" onClick={() => openScopedList('/reports', estateId, router)}>
                Reports
              </Button>
            </Stack>
          }
        >
          {(workspace.recentPayments ?? []).length === 0 ? (
            <WorkspaceEmpty>No confirmed receipts recorded for this estate.</WorkspaceEmpty>
          ) : (
            <TableContainer>
              <Table size="small" aria-label="Recent estate payments">
                <TableHead>
                  <TableRow>
                    <TableCell>Date</TableCell>
                    <TableCell>Tenant</TableCell>
                    <TableCell>House</TableCell>
                    <TableCell>Source</TableCell>
                    <TableCell>Status</TableCell>
                    <TableCell>Reference</TableCell>
                    <TableCell align="right">Amount</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {workspace.recentPayments!.map((payment) => (
                    <TableRow key={payment._id}>
                      <TableCell sx={{ whiteSpace: 'nowrap' }}>{dateFormat(payment.paymentDate, 'DD MMM YYYY')}</TableCell>
                      <TableCell>{payment.tenantName || '—'}</TableCell>
                      <TableCell>{payment.houseNumber ? `House ${payment.houseNumber}` : '—'}</TableCell>
                      <TableCell><PaymentOriginChip origin={payment.origin as never} /></TableCell>
                      <TableCell><PaymentStatusChip status={payment.status as never} /></TableCell>
                      <TableCell>{payment.paymentReference || '—'}</TableCell>
                      <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{formatCents(payment.amountCents)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </WorkspaceCard>
      )}

      {tab === 'Billing' && (
        <Stack spacing={2}>
          <WorkspaceCard title="Billing defaults" description="Applied when houses do not override due day or billing mode.">
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} flexWrap="wrap" useFlexGap>
              <ConfigLine label="Default due day" value={estate.defaultDueDay != null ? String(estate.defaultDueDay) : 'Not available'} inline />
              <ConfigLine label="Billing SMS mode" value={billingSmsModeLabel(estate.billingSmsMode)} inline />
              {estate.billingSmsTemplateVersion ? (
                <ConfigLine label="Statement template version" value={estate.billingSmsTemplateVersion} inline />
              ) : null}
            </Stack>
          </WorkspaceCard>
          <WorkspaceCard title="Period charges" description="Generate this period's rent charges for occupied houses. Safe to run more than once.">
            <EstateBillingGenerate estateId={estateId} />
            <Button
              variant="outlined"
              size="small"
              sx={{ mt: 1.5 }}
              onClick={() => openScopedList('/houses', estateId, router)}
            >
              Configure house billing
            </Button>
          </WorkspaceCard>
          <UtilityRatesCard estateId={estateId} canManage={canManage} />
          <EstateUtilityBillingPanel estateId={estateId} canManage={canManage} />
        </Stack>
      )}

      {tab === 'SMS' && (
        <Stack spacing={2}>
          <WorkspaceCard title="Billing SMS workflow" description="Statement-based billing notifications respect per-tenant opt-outs and delivery controls.">
            <Typography variant="body2" fontWeight={600}>{billingSmsModeLabel(estate.billingSmsMode)}</Typography>
            <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 0.5, lineHeight: 1.5 }}>
              Automatic mode queues statement-based billing SMS on the configured schedule; manual mode requires operators to send explicitly.
              The provider&apos;s acceptance is not proof of handset delivery.
            </Typography>
            <Stack direction="row" spacing={1} sx={{ mt: 1.5 }} flexWrap="wrap" useFlexGap>
              <Button variant="contained" size="small" onClick={() => openScopedList('/sms', estateId, router)}>
                SMS for this estate
              </Button>
              <Button variant="outlined" size="small" onClick={() => openScopedList('/sms', estateId, router)}>SMS workspace</Button>
            </Stack>
          </WorkspaceCard>
        </Stack>
      )}

      {tab === 'Activity' && (
        <WorkspaceCard
          title="Estate activity"
          description="Persisted estate-scoped events: payments and allocations, tenancy moves, billing runs, adjustments and statements, utility readings, SMS and banking/M-PESA mappings where configured."
        >
          {(workspace.activity ?? []).length === 0 ? (
            <WorkspaceEmpty>
              No estate-scoped activity recorded yet. Payments, tenancy moves, billing runs, statements, adjustments,
              utility readings and SMS events appear here once they are persisted.
            </WorkspaceEmpty>
          ) : (
            <Stack spacing={1.5} divider={<Divider flexItem />}>
              {workspace.activity!.map((event) => {
                const targets = activityTargets(event);
                const metaItems = activityMetaItems(event);
                return (
                  <Box key={event._id}>
                    <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between" flexWrap="wrap" useFlexGap>
                      <Typography variant="body2" fontWeight={600}>{activityLabel(event.action)}</Typography>
                      <Typography variant="caption" color="text.secondary" sx={{ whiteSpace: 'nowrap' }}>
                        {dateFormat(event.createdAt, 'DD MMM YYYY HH:mm')}
                      </Typography>
                    </Stack>
                    {event.description ? (
                      <Typography variant="body2" color="text.secondary" component="div" sx={{ mt: 0.25 }}>
                        {event.description}
                      </Typography>
                    ) : null}
                    {metaItems.length > 0 ? (
                      <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 0.25 }}>
                        {metaItems.join(' · ')}
                      </Typography>
                    ) : null}
                    {targets.length > 0 ? (
                      <Stack direction="row" spacing={1} sx={{ mt: 0.75 }} flexWrap="wrap" useFlexGap>
                        {targets.map((target) => (
                          <Button
                            key={`${event._id}:${target.kind}:${target.id}`}
                            size="small"
                            variant="text"
                            onClick={() => openWorkspace(target.kind, target.id, router)}
                          >
                            {target.label}
                          </Button>
                        ))}
                      </Stack>
                    ) : null}
                  </Box>
                );
              })}
            </Stack>
          )}
        </WorkspaceCard>
      )}
    </>
  );
}

function EstateUtilityTypeCard({
  type,
  row,
  period,
}: {
  type: 'WATER' | 'ELECTRICITY';
  row?: EstateUtilityTypeSummary;
  period: string;
}) {
  const unit = utilityUnit(type);
  const rate = row?.latestRate ?? null;
  const billed = row?.billedCents ?? 0;
  const paid = row?.paidCents ?? 0;
  const outstanding = row?.outstandingCents ?? 0;
  const chargeCount = row?.chargeCount ?? 0;
  const readingCount = row?.readingCount ?? 0;
  const approved = row?.approvedReadings ?? 0;
  const pending = row?.pendingReadings ?? 0;
  const rejected = row?.rejectedReadings ?? 0;
  const meteredHouses = row?.meteredConfigHouseCount ?? 0;
  const hasUsage = readingCount > 0 || chargeCount > 0;
  const missingRate = hasUsage && !rate;
  const missingConfig = readingCount > 0 && meteredHouses === 0;

  return (
    <Box sx={{ p: 1.75, border: '1px solid', borderColor: 'divider', borderRadius: 2, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}>
      <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
        <Typography variant="subtitle2" component="h3" fontWeight={700}>{type}</Typography>
        <Chip size="small" label={unit} variant="outlined" />
        <Typography variant="caption" color="text.secondary">Utility · {period}</Typography>
      </Stack>
      <Typography variant="caption" color="text.secondary" component="div">
        {rate
          ? `Rate ${formatRatePerUnit(rate.rateMilliCentsPerUnit)} per ${unit} · effective ${rate.effectiveFromPeriod} (v${rate.version})`
          : `No effective ${type} rate configured.`}
      </Typography>
      <Typography variant="caption" color="text.secondary" component="div">
        {meteredHouses > 0
          ? `${meteredHouses} active house${meteredHouses === 1 ? '' : 's'} with a METERED ${type} billing line.`
          : `No active house has a METERED ${type} billing line.`}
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
          ? `${approved} approved · ${pending} pending · ${rejected} rejected`
          : `No ${type} readings recorded.`}
      </Typography>
      {missingRate ? (
        <Alert severity="warning">
          {type} charges or readings exist, but no effective {type} rate is configured. Metered {type} charges cannot
          be finalized until a rate is set.
        </Alert>
      ) : null}
      {missingConfig ? (
        <Alert severity="warning">
          No active house has a METERED {type} billing line, so these readings cannot be billed automatically.
        </Alert>
      ) : null}
      {pending > 0 ? (
        <Alert severity="info">
          {pending} {type} reading{pending === 1 ? '' : 's'} awaiting approval. Pending readings do not affect bills until approved.
        </Alert>
      ) : null}
      {!hasUsage ? (
        <Typography variant="caption" color="text.secondary" component="div">
          No {type} charges or readings recorded for {period}.
        </Typography>
      ) : null}
    </Box>
  );
}

function EstateOtherChargesCard({
  other,
  period,
}: {
  other?: {
    chargeType: string;
    billedCents: number;
    paidCents: number;
    outstandingCents: number;
    chargeCount: number;
  };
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
        OTHER charges (such as litter or service fees) are kept separate from utility totals.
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
    </Box>
  );
}

function ConfigLine({ label, value, inline = false }: { label: string; value: string; inline?: boolean }) {
  return (
    <Box sx={{ minWidth: inline ? 140 : 0 }}>
      <Typography variant="caption" color="text.secondary" component="div">{label}</Typography>
      <Typography variant="body2" fontWeight={600}>{value}</Typography>
    </Box>
  );
}

function FactTile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Box sx={{ p: 1.5, borderRadius: 2, border: '1px solid', borderColor: 'divider', bgcolor: '#F8FAFC', minWidth: 0 }}>
      <Typography variant="caption" color="text.secondary" component="div">{label}</Typography>
      <Typography fontWeight={700} sx={{ fontVariantNumeric: 'tabular-nums', overflowWrap: 'anywhere' }}>{value}</Typography>
      {hint ? <Typography variant="caption" color="text.secondary" component="div">{hint}</Typography> : null}
    </Box>
  );
}

function InventoryRow({
  house,
  onOpen,
  onOpenTenant,
}: {
  house: EstateInventoryHouse;
  onOpen: () => void;
  onOpenTenant?: () => void;
}) {
  const state = !house.isActive ? 'INACTIVE' : house.status === 'occupied' ? 'OCCUPIED' : 'VACANT';
  return (
    <TableRow hover>
      <TableCell>
        <Typography
          component="button"
          onClick={onOpen}
          sx={{ fontWeight: 600, background: 'none', border: 0, p: 0, cursor: 'pointer', color: 'primary.main', font: 'inherit' }}
        >
          House {house.houseNumber}
        </Typography>
      </TableCell>
      <TableCell>{house.houseTypeName || 'Unclassified'}</TableCell>
      <TableCell><WorkspaceStatusChip status={state} /></TableCell>
      <TableCell>
        {house.tenantId && house.tenantName ? (
          <Typography
            component="button"
            onClick={onOpenTenant}
            sx={{ background: 'none', border: 0, p: 0, cursor: 'pointer', color: 'primary.main', font: 'inherit', textAlign: 'left' }}
          >
            {house.tenantName}
          </Typography>
        ) : (
          '—'
        )}
      </TableCell>
      <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
        {formatCents(house.currentPeriodOutstandingCents)}
      </TableCell>
      <TableCell align="right">
        <Button size="small" variant="text" onClick={onOpen}>Open</Button>
      </TableCell>
    </TableRow>
  );
}

function EstateBillingGenerate({ estateId }: { estateId: string }) {
  const { user } = useSession();
  const canManage = user ? permissions.canManageHouses(user.role) : false;
  const connectivity = useConnectivity();
  const canReach = connectivity.state === 'online' || connectivity.state === 'syncing' || connectivity.state === 'sync-error';
  const queryClient = useQueryClient();
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const run = useMutation({
    mutationFn: () => billingApi.generate({ estateId }),
    onSuccess: (data) => {
      setErr(null);
      const generated = data.estates[0];
      setMsg(
        `Period ${data.period}: created ${data.created} new charge(s).` +
          (generated ? ` ${generated.eligibleTenancies} full-period tenancy(ies) eligible.` : '') +
          (generated && generated.partialPeriodExcluded > 0
            ? ` ${generated.partialPeriodExcluded} tenancy(ies) that started or ended mid-period were not billed and need a manual decision.`
            : '') +
          ' Re-runs create no duplicates.'
      );
      queryClient.invalidateQueries({ queryKey: ['estate-workspace', estateId] });
    },
    onError: (e) => {
      setMsg(null);
      setErr(apiErrorMessage(e, 'Unable to generate billing.'));
    },
  });
  if (!canManage) {
    return <Typography variant="body2" color="text.secondary">Only owners and admins can generate period charges.</Typography>;
  }
  return (
    <Box>
      {msg ? <Alert severity="success" sx={{ mb: 1 }}>{msg}</Alert> : null}
      {err ? <Alert severity="error" role="alert" sx={{ mb: 1 }}>{err}</Alert> : null}
      {!canReach ? <Alert severity="warning" sx={{ mb: 1 }}>Generating charges requires a connection to the server.</Alert> : null}
      <Button
        variant="contained"
        size="small"
        disabled={!canReach || run.isPending}
        onClick={() => { setMsg(null); setErr(null); run.mutate(); }}
      >
        {!canReach ? 'Offline' : run.isPending ? 'Generating…' : 'Generate period charges'}
      </Button>
    </Box>
  );
}
