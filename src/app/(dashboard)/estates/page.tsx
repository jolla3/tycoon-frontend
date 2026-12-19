'use client';

// Estate portfolio. Every portfolio total and estate card metric comes from
// GET /estates (live House / Tenant / RentCharge records); nothing is
// estimated or re-summed from client-side data.

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  Box,
  Button,
  Card,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Select,
  Skeleton,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { Building2, Home, Plus, Search, Users } from 'lucide-react';
import { PageHeader } from '@/components/layout/page-header';
import { FreshnessBadge } from '@/components/data-display/freshness-badge';
import { KpiCard } from '@/components/data-display/kpi-card';
import { ErrorState } from '@/components/feedback/error-state';
import { useCachedQuery } from '@/hooks/use-cached-query';
import { estatesApi, visibleTo, type EstateInsight, type EstateWithMetrics } from '@/lib/api/estates';
import { useSession } from '@/features/auth/session-context';
import { permissions } from '@/lib/permissions/permissions';
import { ApiError, apiErrorMessage } from '@/lib/api/client';
import { formatCents, formatMaybeNumber } from '@/lib/formatting/currency';
import { openScopedList, openWorkspace } from '@/lib/navigation/workspace';
import { WorkspaceCard, WorkspaceEmpty, WorkspaceInsights, WorkspaceStatusChip } from '@/features/workspaces/workspace-ui';

type PortfolioFilter = 'all' | 'outstanding' | 'vacant' | 'inactive' | 'no-houses';
type PortfolioSort = 'name' | 'outstanding' | 'houses' | 'collection';

function totalHouses(estate: EstateWithMetrics): number {
  const m = estate.metrics;
  if (!m) return 0;
  return m.totalHouseCount ?? (m.houseCount + (m.inactiveHouseCount ?? 0));
}

export default function EstatesPage() {
  const router = useRouter();
  const { user } = useSession();
  const queryClient = useQueryClient();
  const [createOpen, setCreateOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<PortfolioFilter>('all');
  const [sort, setSort] = useState<PortfolioSort>('name');

  const identity = user ? `${user.clientId}:${user.email}` : 'anon';
  const { data, freshness, cachedAt, isLoading, error } = useCachedQuery(
    `${identity}:estates:list`,
    ['estates', identity],
    () => estatesApi.list()
  );
  const estates = data ? visibleTo(data, user?.estateIds) : undefined;
  const canManage = user ? permissions.canManageEstates(user.role) : false;

  const portfolio = useMemo(() => {
    const rows = estates ?? [];
    let totalHousesCount = 0;
    let activeHouses = 0;
    let inactiveHouses = 0;
    let occupiedHouses = 0;
    let vacantHouses = 0;
    let unclassifiedHouses = 0;
    let activeTenants = 0;
    let billedCents = 0;
    let collectedCents = 0;
    let outstandingCents = 0;
    let openOutstandingCents = 0;
    for (const estate of rows) {
      const m = estate.metrics;
      if (!m) continue;
      const total = totalHouses(estate);
      totalHousesCount += total;
      activeHouses += m.houseCount;
      inactiveHouses += m.inactiveHouseCount ?? Math.max(total - m.houseCount, 0);
      occupiedHouses += m.occupiedHouses;
      vacantHouses += m.vacantHouses;
      unclassifiedHouses += m.unclassifiedHouses ?? 0;
      activeTenants += m.tenantCount;
      billedCents += m.billedCents;
      collectedCents += m.collectedCents;
      outstandingCents += m.outstandingCents;
      openOutstandingCents += m.openOutstandingCents ?? 0;
    }
    return {
      count: rows.length,
      totalHousesCount,
      activeHouses,
      inactiveHouses,
      occupiedHouses,
      vacantHouses,
      unclassifiedHouses,
      activeTenants,
      billedCents,
      collectedCents,
      outstandingCents,
      openOutstandingCents,
      collectionRatePercent:
        billedCents > 0 ? Math.round((collectedCents / billedCents) * 1000) / 10 : null,
    };
  }, [estates]);

  const insights = useMemo<EstateInsight[]>(() => {
    const rows = estates ?? [];
    if (rows.length === 0) return [];
    const out: EstateInsight[] = [];
    const withOutstanding = rows.filter((e) => (e.metrics?.outstandingCents ?? 0) > 0);
    if (withOutstanding.length > 0) {
      out.push({
        id: 'portfolio-outstanding',
        severity: 'warning',
        title: `${withOutstanding.length} estate${withOutstanding.length === 1 ? '' : 's'} with current-period outstanding balances`,
        detail: `${formatCents(portfolio.outstandingCents)} outstanding across ${withOutstanding.map((e) => e.name).join(', ')}. ${formatCents(portfolio.billedCents)} billed this period.`,
      });
    }
    const withVacancy = rows.filter((e) => (e.metrics?.vacantHouses ?? 0) > 0);
    if (withVacancy.length > 0) {
      out.push({
        id: 'portfolio-vacancy',
        severity: 'info',
        title: `${portfolio.vacantHouses} vacant active house${portfolio.vacantHouses === 1 ? '' : 's'}`,
        detail: `Vacancy recorded on ${withVacancy.map((e) => e.name).join(', ')}.`,
      });
    }
    const withoutHouses = rows.filter((e) => totalHouses(e) === 0);
    if (withoutHouses.length > 0) {
      out.push({
        id: 'portfolio-no-houses',
        severity: 'info',
        title: `${withoutHouses.length} estate${withoutHouses.length === 1 ? '' : 's'} without houses`,
        detail: `No active house records yet on ${withoutHouses.map((e) => e.name).join(', ')}.`,
      });
    }
    if (portfolio.inactiveHouses > 0) {
      out.push({
        id: 'portfolio-inactive',
        severity: 'info',
        title: `${portfolio.inactiveHouses} inactive house${portfolio.inactiveHouses === 1 ? '' : 's'}`,
        detail: 'Inactive houses remain visible in the estate inventory and are not treated as billable occupancy.',
      });
    }
    if (portfolio.unclassifiedHouses > 0) {
      out.push({
        id: 'portfolio-unclassified',
        severity: 'warning',
        title: `${portfolio.unclassifiedHouses} unclassified house${portfolio.unclassifiedHouses === 1 ? '' : 's'}`,
        detail: 'Assign a house type so recurring billing terms resolve for those houses.',
      });
    }
    if (out.length === 0) {
      out.push({
        id: 'portfolio-clear',
        severity: 'success',
        title: 'No portfolio exceptions flagged',
        detail: `${portfolio.activeHouses} active house${portfolio.activeHouses === 1 ? '' : 's'} across ${rows.length} estate${rows.length === 1 ? '' : 's'}; no current-period outstanding balance, vacancy or unclassified house is recorded.`,
      });
    }
    return out;
  }, [estates, portfolio]);

  const filteredEstates = useMemo(() => {
    let rows = [...(estates ?? [])];
    const term = search.trim().toLowerCase();
    if (term) {
      rows = rows.filter((e) =>
        `${e.name} ${e.address ?? ''} ${e.currency ?? ''}`.toLowerCase().includes(term)
      );
    }
    if (filter === 'outstanding') rows = rows.filter((e) => (e.metrics?.outstandingCents ?? 0) > 0);
    else if (filter === 'vacant') rows = rows.filter((e) => (e.metrics?.vacantHouses ?? 0) > 0);
    else if (filter === 'inactive') rows = rows.filter((e) => (e.metrics?.inactiveHouseCount ?? 0) > 0);
    else if (filter === 'no-houses') rows = rows.filter((e) => totalHouses(e) === 0);
    rows.sort((a, b) => {
      if (sort === 'outstanding') {
        return (b.metrics?.outstandingCents ?? 0) - (a.metrics?.outstandingCents ?? 0);
      }
      if (sort === 'houses') return totalHouses(b) - totalHouses(a);
      if (sort === 'collection') {
        const ar = a.metrics?.collectionRatePercent;
        const br = b.metrics?.collectionRatePercent;
        if (ar == null && br == null) return a.name.localeCompare(b.name);
        if (ar == null) return 1;
        if (br == null) return -1;
        return ar - br;
      }
      return a.name.localeCompare(b.name);
    });
    return rows;
  }, [estates, search, filter, sort]);

  const filtersActive = Boolean(search.trim()) || filter !== 'all';
  const resetFilters = () => {
    setSearch('');
    setFilter('all');
  };
  const ratePercent = (value: number | null | undefined) =>
    typeof value === 'number' && Number.isFinite(value) ? `${value}%` : 'Not available';

  return (
    <>
      <PageHeader
        title="Estates"
        description="Portfolio of your accessible estates with authoritative occupancy, billing and outstanding balances"
        actions={
          canManage ? (
            <Button variant="contained" startIcon={<Plus size={16} />} onClick={() => setCreateOpen(true)}>
              New Estate
            </Button>
          ) : null
        }
      />

      {user && !permissions.canManageEstates(user.role) && (user.estateIds?.length ?? 0) > 0 ? (
        <Alert severity="info" sx={{ mb: 2 }}>
          Showing estates assigned to you. API estate isolation still applies.
        </Alert>
      ) : null}

      {freshness !== 'live' ? (
        <Box sx={{ mb: 1.5 }}>
          <FreshnessBadge freshness={freshness} cachedAt={cachedAt} />
        </Box>
      ) : null}

      {error ? <Box sx={{ mb: 2 }}><ErrorState error={error} /></Box> : null}

      {isLoading ? (
        <Stack spacing={2}>
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', md: 'repeat(4, minmax(0, 1fr))' },
              gap: 1.5,
            }}
          >
            {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => <Skeleton key={i} variant="rounded" height={108} />)}
          </Box>
          <Skeleton variant="rounded" height={280} />
        </Stack>
      ) : null}

      {!isLoading && !error && (estates?.length ?? 0) === 0 ? (
        <WorkspaceCard>
          <Stack spacing={1.25} alignItems="flex-start" sx={{ py: 2 }}>
            <Building2 size={28} />
            <Typography variant="h6" component="h2">No estates yet</Typography>
            <Typography variant="body2" color="text.secondary">
              Estates you manage will appear here with live occupancy, billing and outstanding balances.
            </Typography>
            {canManage ? (
              <Button variant="contained" startIcon={<Plus size={16} />} onClick={() => setCreateOpen(true)}>
                Create the first estate
              </Button>
            ) : null}
          </Stack>
        </WorkspaceCard>
      ) : null}

      {!isLoading && !error && (estates?.length ?? 0) > 0 ? (
        <Stack spacing={2}>
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', md: 'repeat(4, minmax(0, 1fr))' },
              gap: 1.5,
            }}
          >
            <KpiCard
              label="Estates in portfolio"
              value={formatMaybeNumber(portfolio.count)}
              note={`${portfolio.activeHouses} active house${portfolio.activeHouses === 1 ? '' : 's'} · ${portfolio.inactiveHouses} inactive`}
              icon={<Building2 size={16} />}
            />
            <KpiCard
              label="Occupancy (active houses)"
              value={`${formatMaybeNumber(portfolio.occupiedHouses)} occupied`}
              note={`${portfolio.vacantHouses} vacant · ${portfolio.unclassifiedHouses} unclassified`}
              icon={<Home size={16} />}
              accent={portfolio.vacantHouses > 0 ? 'warning' : 'success'}
            />
            <KpiCard
              label="Current-period billed"
              value={formatCents(portfolio.billedCents)}
              note={`Collected ${formatCents(portfolio.collectedCents)} · ${ratePercent(portfolio.collectionRatePercent)}`}
            />
            <KpiCard
              label="Current-period outstanding"
              value={formatCents(portfolio.outstandingCents)}
              note={`Open charges all periods ${formatCents(portfolio.openOutstandingCents)}`}
              accent={portfolio.outstandingCents > 0 ? 'warning' : 'success'}
            />
            <KpiCard
              label="Portfolio collection rate"
              value={ratePercent(portfolio.collectionRatePercent)}
              note="Collected against current-period billed"
              accent={portfolio.collectionRatePercent != null && portfolio.collectionRatePercent < 100 ? 'warning' : 'success'}
            />
            <KpiCard
              label="Active tenants"
              value={formatMaybeNumber(portfolio.activeTenants)}
              icon={<Users size={16} />}
            />
            <KpiCard
              label="Total houses recorded"
              value={formatMaybeNumber(portfolio.totalHousesCount)}
              note={`${portfolio.activeHouses} active · ${portfolio.inactiveHouses} inactive`}
            />
            <KpiCard
              label="Open charges (all periods)"
              value={formatCents(portfolio.openOutstandingCents)}
              note="Unpaid balances across all periods"
            />
          </Box>

          <WorkspaceInsights insights={insights} />

          <WorkspaceCard
            title="Estate portfolio"
            description="Filter and search accessible estates. Financial figures are for the current billing period unless labelled otherwise; inactive houses remain in the inventory counts."
          >
            <Stack
              direction={{ xs: 'column', md: 'row' }}
              spacing={1.25}
              sx={{ mb: 2 }}
              flexWrap="wrap"
              useFlexGap
              alignItems={{ md: 'center' }}
            >
              <TextField
                size="small"
                placeholder="Search estate name, address or currency"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                InputProps={{
                  startAdornment: <Search size={16} style={{ marginRight: 8, opacity: 0.6 }} />,
                }}
                inputProps={{ 'aria-label': 'Search estates' }}
                sx={{ minWidth: 240, flex: { md: 1 } }}
              />
              <Select
                size="small"
                value={filter}
                onChange={(e) => setFilter(e.target.value as PortfolioFilter)}
                inputProps={{ 'aria-label': 'Filter estates' }}
                sx={{ minWidth: 210 }}
              >
                <MenuItem value="all">All estates</MenuItem>
                <MenuItem value="outstanding">With period outstanding</MenuItem>
                <MenuItem value="vacant">With vacant active houses</MenuItem>
                <MenuItem value="inactive">With inactive houses</MenuItem>
                <MenuItem value="no-houses">Without houses</MenuItem>
              </Select>
              <Select
                size="small"
                value={sort}
                onChange={(e) => setSort(e.target.value as PortfolioSort)}
                inputProps={{ 'aria-label': 'Sort estates' }}
                sx={{ minWidth: 190 }}
              >
                <MenuItem value="name">Sort: Name A–Z</MenuItem>
                <MenuItem value="outstanding">Sort: Outstanding high–low</MenuItem>
                <MenuItem value="houses">Sort: Houses high–low</MenuItem>
                <MenuItem value="collection">Sort: Collection rate low–high</MenuItem>
              </Select>
              {filtersActive ? (
                <Button size="small" variant="outlined" onClick={resetFilters}>
                  Clear filters
                </Button>
              ) : null}
              <Typography variant="caption" color="text.secondary" sx={{ ml: { md: 'auto' } }}>
                Showing {filteredEstates.length} of {estates?.length ?? 0} estate{estates?.length === 1 ? '' : 's'}
              </Typography>
            </Stack>

            {filteredEstates.length === 0 ? (
              <WorkspaceEmpty>No estates match these filters.</WorkspaceEmpty>
            ) : (
              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: { xs: '1fr', xl: 'repeat(2, minmax(0, 1fr))' },
                  gap: 2,
                }}
              >
                {filteredEstates.map((estate) => (
                  <EstateCard key={estate._id} estate={estate} router={router} />
                ))}
              </Box>
            )}
          </WorkspaceCard>
        </Stack>
      ) : null}

      {canManage ? (
        <CreateEstateDialog
          open={createOpen}
          onClose={() => setCreateOpen(false)}
          onCreated={() => queryClient.invalidateQueries({ queryKey: ['estates'] })}
        />
      ) : null}
    </>
  );
}

function EstateCard({
  estate,
  router,
}: {
  estate: EstateWithMetrics;
  router: { push: (href: string) => void };
}) {
  const m = estate.metrics;
  const activeHouses = m?.houseCount ?? 0;
  const inactiveHouses = m?.inactiveHouseCount ?? Math.max(totalHouses(estate) - activeHouses, 0);
  const occupancyRate = m && activeHouses > 0
    ? Math.round((m.occupiedHouses / activeHouses) * 1000) / 10
    : null;
  const collectionRate = m?.collectionRatePercent;

  return (
    <Card sx={{ p: 2, height: '100%', display: 'flex', flexDirection: 'column', gap: 1.5 }}>
      <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'flex-start' }} spacing={1.25}>
        <Box sx={{ minWidth: 0 }}>
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
            <Typography variant="h6" component="h3" sx={{ fontWeight: 700 }}>
              {estate.name}
            </Typography>
            <WorkspaceStatusChip status={estate.isActive === false ? 'INACTIVE' : 'ACTIVE'} />
          </Stack>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25 }}>
            {[estate.address || 'No address', estate.currency || 'KES'].join(' · ')}
          </Typography>
        </Box>
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ flexShrink: 0 }}>
          <Button
            size="small"
            variant="outlined"
            onClick={() => openScopedList('/houses', estate._id, router)}
          >
            Houses
          </Button>
          <Button size="small" variant="contained" onClick={() => openWorkspace('estate', estate._id, router)}>
            Open workspace
          </Button>
        </Stack>
      </Stack>

      {m ? (
        <>
          <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
            <Chip size="small" label={`${activeHouses} active house${activeHouses === 1 ? '' : 's'}`} />
            <Chip size="small" color="success" variant="outlined" label={`${m.occupiedHouses} occupied`} />
            <Chip size="small" variant="outlined" label={`${m.vacantHouses} vacant`} />
            {inactiveHouses > 0 ? <Chip size="small" color="default" variant="outlined" label={`${inactiveHouses} inactive`} /> : null}
            {occupancyRate != null ? <Chip size="small" variant="outlined" label={`${occupancyRate}% occupancy`} /> : null}
            <Chip size="small" variant="outlined" label={`${m.tenantCount} active tenant${m.tenantCount === 1 ? '' : 's'}`} />
            {m.houseTypeCount != null ? <Chip size="small" variant="outlined" label={`${m.houseTypeCount} house type${m.houseTypeCount === 1 ? '' : 's'}`} /> : null}
            {(m.unclassifiedHouses ?? 0) > 0 ? (
              <Chip size="small" color="warning" variant="outlined" label={`${m.unclassifiedHouses} unclassified`} />
            ) : null}
          </Stack>

          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', sm: 'repeat(4, minmax(0, 1fr))' },
              gap: 1.25,
              p: 1.5,
              borderRadius: 1.5,
              border: '1px solid',
              borderColor: 'divider',
              bgcolor: '#F8FAFC',
            }}
          >
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="caption" color="text.secondary" component="div">
                Billed · {m.period || 'current period'}
              </Typography>
              <Typography fontWeight={700} sx={{ fontVariantNumeric: 'tabular-nums', overflowWrap: 'anywhere' }}>
                {formatCents(m.billedCents)}
              </Typography>
            </Box>
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="caption" color="text.secondary" component="div">Collected</Typography>
              <Typography fontWeight={700} sx={{ fontVariantNumeric: 'tabular-nums', overflowWrap: 'anywhere' }}>
                {formatCents(m.collectedCents)}
              </Typography>
            </Box>
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="caption" color="text.secondary" component="div">Period outstanding</Typography>
              <Typography fontWeight={700} color={m.outstandingCents > 0 ? 'warning.main' : 'text.primary'} sx={{ fontVariantNumeric: 'tabular-nums', overflowWrap: 'anywhere' }}>
                {formatCents(m.outstandingCents)}
              </Typography>
            </Box>
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="caption" color="text.secondary" component="div">Open balances (all periods)</Typography>
              <Typography fontWeight={700} sx={{ fontVariantNumeric: 'tabular-nums', overflowWrap: 'anywhere' }}>
                {formatCents(m.openOutstandingCents ?? 0)}
              </Typography>
            </Box>
          </Box>

          <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" useFlexGap spacing={1}>
            <Typography variant="caption" color="text.secondary">
              Period collection rate: {collectionRate != null ? `${collectionRate}%` : 'Not available'}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              Open charges (all periods) are not limited to {m.period || 'this period'}.
            </Typography>
          </Stack>
        </>
      ) : (
        <Typography variant="body2" color="text.secondary">
          Metrics unavailable for this estate.
        </Typography>
      )}
    </Card>
  );
}

function CreateEstateDialog({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: () => void }) {
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const close = () => {
    setFormError(null);
    onClose();
  };

  const mutation = useMutation({
    mutationFn: () => estatesApi.create({ name: name.trim(), address: address.trim() || undefined }),
    onSuccess: () => {
      onCreated();
      setName('');
      setAddress('');
      setFormError(null);
      onClose();
    },
    onError: (err) => setFormError(apiErrorMessage(err, 'Unable to create estate.')),
  });

  return (
    <Dialog open={open} onClose={close} fullWidth maxWidth="xs" aria-labelledby="create-estate-title">
      <DialogTitle id="create-estate-title">New Estate</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          {formError ? <Alert severity="error" role="alert">{formError}</Alert> : null}
          <TextField
            label="Estate name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            autoFocus
            fullWidth
          />
          <TextField
            label="Address"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            fullWidth
          />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={close}>Cancel</Button>
        <Button
          variant="contained"
          disabled={!name.trim() || mutation.isPending}
          onClick={() => {
            setFormError(null);
            mutation.mutate();
          }}
        >
          {mutation.isPending ? 'Creating…' : 'Create'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
