'use client';

import { useRouter } from 'next/navigation';
import { openWorkspace, readListScopeEstate, setListScopeEstate } from '@/lib/navigation/workspace';

import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Card,
  Button,
  Stack,
  TextField,
  MenuItem,
  Select,
  FormControl,
  FormHelperText,
  InputLabel,
  Alert,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Typography,
  Chip,
  Box,
} from '@mui/material';
import { Home, Plus, Search } from 'lucide-react';
import { PageHeader } from '@/components/layout/page-header';
import { DataTable, type DataTableColumn } from '@/components/data-display/data-table';
import { DetailDrawer } from '@/components/ui/detail-drawer';
import { FreshnessBadge } from '@/components/data-display/freshness-badge';
import { useCachedQuery } from '@/hooks/use-cached-query';
import { houseTypesApi } from '@/lib/api/house-types';
import { estateKeys } from '@/lib/query/keys';
import { housesApi, type BillingMethod, type ChargeType } from '@/lib/api/houses';
import { formatAmount, formatCents, formatMaybeCents } from '@/lib/formatting/currency';
import { parseMoneyToCents, utilityUnit } from '@/features/utilities/utility-format';
import { useVisibleEstates } from '@/features/estates/use-visible-estates';
import { useSession } from '@/features/auth/session-context';
import { permissions } from '@/lib/permissions/permissions';
import { ApiError } from '@/lib/api/client';
import { useConnectivity } from '@/lib/sync/connectivity';
import { ErrorState } from '@/components/feedback/error-state';
import type { House } from '@/types/api';

export default function HousesPage() {
  const router = useRouter();
  const { user } = useSession();
  const { estates } = useVisibleEstates();
  const queryClient = useQueryClient();

  const [estateId, setEstateId] = useState<string>('');
  const [status, setStatus] = useState<string>('');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<House | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [billingOpen, setBillingOpen] = useState(false);
  const [houseTypeFilter, setHouseTypeFilter] = useState<string>('');

  // The houses register honors estate-scoped navigation (e.g. Estate → Houses)
  // by restoring the estate filter from sessionStorage, never from a URL id.
  useEffect(() => {
    const scopedEstate = readListScopeEstate();
    if (scopedEstate) setEstateId(scopedEstate);
  }, []);

  const isActiveFilter = status === 'active' ? true : status === 'inactive' ? false : undefined;
  const statusFilter = status === 'occupied' || status === 'vacant' ? status : undefined;

  // House types are estate-scoped on the backend, so the filter dropdown only
  // offers types for the selected estate (or all visible estates when none is chosen).
  const { data: houseTypes } = useQuery({
    queryKey: estateKeys.houseTypes(estateId || undefined, true),
    queryFn: () => houseTypesApi.list({ estateId: estateId || undefined, includeInactive: true }),
  });

  // estateId, active state, status, search and house type are all sent to the
  // server and are part of the cache key, so a page never mixes results from
  // another filter. Omitting isActive returns active and inactive houses.
  const identity = user ? `${user.clientId}:${user.email}` : 'anon';
  const { data, freshness, cachedAt, isLoading, error } = useCachedQuery(
    `${identity}:houses:list:${status}:${isActiveFilter ?? 'any'}:${search}:${houseTypeFilter}:${estateId}`,
    [...estateKeys.houses(estateId || undefined, { identity, status, isActive: isActiveFilter, search, houseTypeFilter })],
    () => housesApi.list({
      status: statusFilter,
      isActive: isActiveFilter,
      search: search || undefined,
      houseTypeId: houseTypeFilter || undefined,
      estateId: estateId || undefined,
      limit: 100,
    })
  );

  const filteredItems = data?.items ?? [];
  const totalMatching = data?.pagination.total ?? filteredItems.length;

  const canManage = user ? permissions.canManageHouses(user.role) : false;
  const houseState = (h: House) =>
    h.occupancyState ?? h.state ?? (!h.isActive ? 'INACTIVE' : h.status === 'occupied' ? 'OCCUPIED' : 'VACANT');
  const stateLabel = (h: House) => {
    const state = houseState(h);
    if (state === 'INACTIVE') return 'Inactive';
    if (state === 'OCCUPIED') return 'Occupied';
    if (state === 'VACANT') return 'Vacant';
    return state;
  };
  const stateColor = (h: House): 'success' | 'default' | 'warning' => {
    const state = houseState(h);
    if (state === 'OCCUPIED') return 'success';
    if (state === 'INACTIVE') return 'warning';
    return 'default';
  };

  const columns: DataTableColumn<House>[] = [
    { key: 'houseNumber', header: 'House', render: (h) => (
        <span style={{ fontWeight: 600, cursor: 'pointer' }} onClick={() => openWorkspace('house', h._id, router)}>{h.houseNumber}</span>
      ) },
    { key: 'estate', header: 'Estate', render: (h) => estates?.find((e) => e._id === h.estateId)?.name ?? '—' },
    { key: 'type', header: 'House type', render: (h) => h.houseType?.name || (h.houseTypeId ? '—' : 'Unclassified') },
    { key: 'rent', header: 'Monthly Rent', align: 'right', render: (h) => formatAmount(h.monthlyRent) },
    {
      key: 'status',
      header: 'Status',
      render: (h) => <Chip size="small" label={stateLabel(h)} color={stateColor(h)} variant="outlined" />,
    },
  ];

  return (
    <>
      <PageHeader
        title="Houses"
        description="Every property unit under your accessible estates"
        actions={
          canManage && (
            <Button variant="contained" startIcon={<Plus size={16} />} onClick={() => setCreateOpen(true)}>
              New House
            </Button>
          )
        }
      />

      <Card sx={{ p: 2, mb: 2 }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
          <TextField
            size="small"
            placeholder="Search house number…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            InputProps={{ startAdornment: <Search size={16} style={{ marginRight: 8, opacity: 0.5 }} /> }}
            fullWidth
          />
          <Select
            size="small"
            displayEmpty
            value={estateId}
            onChange={(e) => {
              const next = e.target.value;
              setEstateId(next);
              setListScopeEstate(next || null);
              setHouseTypeFilter('');
            }}
            inputProps={{ 'aria-label': 'Filter houses by estate' }}
            sx={{ minWidth: 160 }}
          >
            <MenuItem value="">All estates</MenuItem>
            {estates?.map((e) => (
              <MenuItem key={e._id} value={e._id}>
                {e.name}
              </MenuItem>
            ))}
          </Select>
          <Select
            size="small"
            displayEmpty
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            inputProps={{ 'aria-label': 'Filter houses by occupancy or active state' }}
            sx={{ minWidth: 170 }}
          >
            <MenuItem value="">All active &amp; inactive</MenuItem>
            <MenuItem value="active">Active houses</MenuItem>
            <MenuItem value="occupied">Occupied (active)</MenuItem>
            <MenuItem value="vacant">Vacant (active)</MenuItem>
            <MenuItem value="inactive">Inactive only</MenuItem>
          </Select>
          <Select
            size="small"
            displayEmpty
            value={houseTypeFilter}
            onChange={(e) => setHouseTypeFilter(e.target.value)}
            inputProps={{ 'aria-label': 'Filter houses by house type' }}
            sx={{ minWidth: 160 }}
          >
            <MenuItem value="">All house types</MenuItem>
            {(houseTypes ?? []).map((ht) => (
              <MenuItem key={ht._id} value={ht._id}>{ht.name}</MenuItem>
            ))}
          </Select>
        </Stack>
      </Card>

      <Card>
        {freshness !== 'live' && (
          <Box sx={{ p: 1.5, pb: 0 }}>
            <FreshnessBadge freshness={freshness} cachedAt={cachedAt} />
          </Box>
        )}
        <Box sx={{ px: 2, pt: 1.5, display: 'flex', justifyContent: 'space-between', gap: 1, flexWrap: 'wrap' }}>
          <Typography variant="body2" color="text.secondary">
            {isLoading ? 'Loading houses…' : `${totalMatching} house${totalMatching === 1 ? '' : 's'} match these filters`}
            {estateId ? ` · ${estates?.find((e) => e._id === estateId)?.name ?? 'Selected estate'}` : ''}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            Register includes active and inactive houses. Inactive houses are excluded from occupancy and billing.
          </Typography>
        </Box>
        <DataTable
          columns={columns}
          rows={filteredItems}
          rowKey={(h) => h._id}
          isLoading={isLoading}
          error={error}
          emptyIcon={Home}
          emptyTitle="No houses found"
          emptyDescription="Try clearing your filters, or add the first house for this estate."
          onRowClick={(h) => setSelected(h)}
          renderMobileCard={(h) => (
            <Card variant="outlined" sx={{ p: 2 }} onClick={() => setSelected(h)}>
              <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
                <Typography fontWeight={600}>House {h.houseNumber}</Typography>
                <Chip size="small" label={stateLabel(h)} color={stateColor(h)} variant="outlined" />
              </Stack>
              <Typography variant="body2" color="text.secondary">
                {formatAmount(h.monthlyRent)} / month{houseState(h) === 'INACTIVE' ? ' · Inactive in inventory' : ''}
              </Typography>
            </Card>
          )}
        />
      </Card>

      <DetailDrawer
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? `House ${selected.houseNumber}` : ''}
        subtitle={estates?.find((e) => e._id === selected?.estateId)?.name}
        actions={
          selected && (
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
              <Button
                size="small"
                variant="contained"
                onClick={() => {
                  if (selected) openWorkspace('house', selected._id, router);
                }}
              >
                Open workspace
              </Button>
              {canManage ? (
                <>
                  <Button size="small" variant="outlined" onClick={() => setEditOpen(true)}>
                    Edit house
                  </Button>
                  <Button size="small" variant="outlined" onClick={() => setBillingOpen(true)}>
                    Billing config
                  </Button>
                </>
              ) : null}
            </Stack>
          )
        }
      >
        {selected && (
          <Stack spacing={2}>
            <DetailRow label="Monthly Rent" value={formatAmount(selected.monthlyRent)} />
            <DetailRow label="Occupancy / status" value={stateLabel(selected)} />
            <DetailRow label="Inventory state" value={selected.isActive === false ? 'Inactive' : 'Active'} />
            <DetailRow label="Due day" value={selected.dueDay ? `Day ${selected.dueDay} of month` : '—'} />
            {selected.paymentReferences && selected.paymentReferences.length > 0 && (
              <DetailRow label="Alternate payment references" value={selected.paymentReferences.join(', ')} />
            )}
          </Stack>
        )}
      </DetailDrawer>

      {canManage && selected && (
        <EditHouseDialog
          open={editOpen}
          onClose={() => setEditOpen(false)}
          house={selected}
          onSaved={(updated) => {
            setSelected(updated);
            queryClient.invalidateQueries({ queryKey: ['houses'] });
          }}
        />
      )}

      {canManage && (
        <CreateHouseDialog
          open={createOpen}
          onClose={() => setCreateOpen(false)}
          estates={estates ?? []}
          onCreated={() => queryClient.invalidateQueries({ queryKey: ['houses'] })}
        />
      )}

      {canManage && selected && (
        <HouseBillingDialog
          open={billingOpen}
          onClose={() => setBillingOpen(false)}
          house={selected}
        />
      )}
    </>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <Box>
      <Typography variant="caption" color="text.secondary">
        {label}
      </Typography>
      <Typography variant="body1">{value}</Typography>
    </Box>
  );
}

function EditHouseDialog({ open, onClose, house, onSaved }: { open: boolean; onClose: () => void; house: House; onSaved: (updated: House) => void }) {
  // Section 6 of this pass: house update via the existing detail-drawer
  // architecture. Only fields house.controller.js#update actually accepts
  // are ever sent — no clientId/estateId ownership fields, since the
  // backend derives those from the authenticated session/existing record,
  // not from client input.
  const { data: houseTypes } = useQuery({
    queryKey: estateKeys.houseTypes(house.estateId, false),
    queryFn: () => houseTypesApi.list({ estateId: house.estateId }),
  });
  const [monthlyRent, setMonthlyRent] = useState(String(house.monthlyRent));
  const [dueDay, setDueDay] = useState(house.dueDay ? String(house.dueDay) : '');
  const [status, setStatus] = useState<'occupied' | 'vacant'>(house.status === 'vacant' ? 'vacant' : 'occupied');
  const [houseTypeId, setHouseTypeId] = useState(house.houseTypeId ? String(house.houseTypeId) : '');
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const mutation = useMutation({
    mutationFn: () =>
      housesApi.update(house._id, {
        monthlyRent: Number(monthlyRent),
        dueDay: dueDay ? Number(dueDay) : undefined,
        status,
houseTypeId: houseTypeId ? houseTypeId : undefined,      }),
    onSuccess: (updated) => {
      setSaved(true);
      onSaved(updated);
    },
    onError: (err) => setFormError(err instanceof ApiError ? err.message : 'Unable to update house.'),
  });

  const valid = Number(monthlyRent) > 0;

  return (
    <Dialog
      open={open}
      onClose={() => {
        setSaved(false);
        onClose();
      }}
      fullWidth
      maxWidth="xs"
    >
      <DialogTitle>Edit House {house.houseNumber}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          {formError && <Alert severity="error">{formError}</Alert>}
          {saved && (
            <Alert severity="success" onClose={() => setSaved(false)}>
              House updated.
            </Alert>
          )}
          <Select displayEmpty value={houseTypeId} onChange={(e) => setHouseTypeId(e.target.value)} fullWidth>
            <MenuItem value="">Unclassified</MenuItem>
            {(houseTypes ?? []).map((t) => (
              <MenuItem key={t._id} value={t._id}>{t.name}</MenuItem>
            ))}
          </Select>
          <TextField label="Monthly rent (KES)" type="number" value={monthlyRent} onChange={(e) => setMonthlyRent(e.target.value)} required />
          <TextField label="Due day of month" type="number" value={dueDay} onChange={(e) => setDueDay(e.target.value)} />
          <Select value={status} onChange={(e) => setStatus(e.target.value as 'occupied' | 'vacant')}>
            <MenuItem value="vacant">Vacant</MenuItem>
            <MenuItem value="occupied">Occupied</MenuItem>
          </Select>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button
          onClick={() => {
            setSaved(false);
            onClose();
          }}
        >
          Close
        </Button>
        <Button
          variant="contained"
          disabled={!valid || mutation.isPending}
          onClick={() => {
            setFormError(null);
            mutation.mutate();
          }}
        >
          {mutation.isPending ? 'Saving…' : 'Save changes'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function CreateHouseDialog({
  open,
  onClose,
  estates,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  estates: { _id: string; name: string }[];
  onCreated: () => void;
}) {
  const [estateId, setEstateId] = useState('');
  const [houseNumber, setHouseNumber] = useState('');
  const [houseTypeId, setHouseTypeId] = useState('');
  const [overrideRent, setOverrideRent] = useState(false);
  const [monthlyRent, setMonthlyRent] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const { data: houseTypes } = useQuery({
    queryKey: estateKeys.houseTypes(estateId || undefined, true),
    queryFn: () => houseTypesApi.list({ estateId, includeInactive: true }),
    enabled: Boolean(estateId),
  });

  const selectedType = useMemo(
    () => (houseTypes ?? []).find((t) => t._id === houseTypeId) ?? null,
    [houseTypes, houseTypeId]
  );

  const inheritedRentKes = selectedType ? selectedType.defaultRentCents / 100 : 0;
  const inheritedLines = selectedType?.defaultBilling ?? [];

  const valid = Boolean(estateId && houseNumber.trim() && houseTypeId);

  const mutation = useMutation({
    mutationFn: () =>
      housesApi.create({
        estateId,
        houseNumber: houseNumber.trim(),
        houseTypeId: houseTypeId || undefined,
        ...(overrideRent && Number(monthlyRent) > 0 ? { monthlyRent: Number(monthlyRent) } : {}),
      }),
    onSuccess: () => {
      onCreated();
      setEstateId('');
      setHouseNumber('');
      setHouseTypeId('');
      setMonthlyRent('');
      setOverrideRent(false);
      onClose();
    },
    onError: (err) => setFormError(err instanceof ApiError ? err.message : 'Unable to create house.'),
  });

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>New House</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          {formError && <Alert severity="error">{formError}</Alert>}
          <Select displayEmpty value={estateId} onChange={(e) => { setEstateId(e.target.value); setHouseTypeId(''); }} fullWidth>
            <MenuItem value="" disabled>
              Select estate
            </MenuItem>
            {estates.map((e) => (
              <MenuItem key={e._id} value={e._id}>
                {e.name}
              </MenuItem>
            ))}
          </Select>
          <TextField label="House number" value={houseNumber} onChange={(e) => setHouseNumber(e.target.value)} required fullWidth />
          <Select displayEmpty value={houseTypeId} onChange={(e) => setHouseTypeId(e.target.value)} fullWidth>
            <MenuItem value="" disabled>
              Select house type
            </MenuItem>
            {(houseTypes ?? []).map((t) => (
              <MenuItem key={t._id} value={t._id}>
                {t.name}
                {t.defaultRentCents > 0 ? ` · KES ${(t.defaultRentCents / 100).toLocaleString()}` : ''}
              </MenuItem>
            ))}
          </Select>
          {selectedType && (
            <Box sx={{ p: 1.5, borderRadius: 2, bgcolor: 'rgba(0,180,216,0.06)', border: '1px solid rgba(0,180,216,0.2)' }}>
              <Typography variant="subtitle2" gutterBottom>
                Inherited billing from {selectedType.name}
              </Typography>
              <Typography variant="body2">Rent: KES {inheritedRentKes.toLocaleString()}/month</Typography>
              {inheritedLines
                .filter((l) => l.chargeType !== 'RENT')
                .map((l, i) => (
                  <Typography key={i} variant="body2">
                    {l.description || l.chargeType}: {formatMaybeCents(l.amountCents)}/month
                  </Typography>
                ))}
              <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1 }}>
                Due day: {selectedType.defaultDueDay ?? 30} · Frequency: Monthly · History is never rewritten when the type changes.
              </Typography>
            </Box>
          )}
          <Button size="small" onClick={() => setOverrideRent((v) => !v)} sx={{ alignSelf: 'flex-start' }}>
            {overrideRent ? 'Hide rent override' : 'Override rent for this house'}
          </Button>
          {overrideRent && (
            <TextField
              label="House-specific monthly rent (KES)"
              type="number"
              value={monthlyRent}
              onChange={(e) => setMonthlyRent(e.target.value)}
              helperText="Optional. Leave off to use the house type default."
              fullWidth
            />
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button
          variant="contained"
          disabled={!valid || mutation.isPending}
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

function HouseBillingDialog({ open, onClose, house }: { open: boolean; onClose: () => void; house: House }) {
  const queryClient = useQueryClient();
  const connectivity = useConnectivity();
  const canReach = connectivity.state === 'online' || connectivity.state === 'syncing' || connectivity.state === 'sync-error';
  const [chargeType, setChargeType] = useState<ChargeType>('RENT');
  const [billingMethod, setBillingMethod] = useState<BillingMethod>('FIXED');
  const [unitLabel, setUnitLabel] = useState('');
  const [amountKes, setAmountKes] = useState('');
  const [dueDay, setDueDay] = useState(house.dueDay ? String(house.dueDay) : '5');
  const [description, setDescription] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const utilityCharge = chargeType === 'WATER' || chargeType === 'ELECTRICITY';
  const effectiveMethod: BillingMethod = utilityCharge ? billingMethod : 'FIXED';

  const { data: configs, isLoading, error, refetch } = useQuery({
    queryKey: ['houses', house._id, 'billing-config'],
    queryFn: () => housesApi.listBillingConfig(house._id),
    enabled: open,
  });

  const save = useMutation({
    mutationFn: () => {
      let amountCents = 0;
      if (effectiveMethod === 'FIXED') {
        const parsed = parseMoneyToCents(amountKes, { field: 'Amount' });
        if (parsed.error || parsed.cents === null) throw new Error(parsed.error ?? 'Enter a valid amount');
        amountCents = parsed.cents;
      }
      const due = dueDay.trim() ? Number(dueDay) : undefined;
      if (due !== undefined && (!Number.isInteger(due) || due < 1 || due > 31)) {
        throw new Error('Due day must be a whole number from 1 to 31');
      }
      return housesApi.upsertBillingConfig(house._id, {
        chargeType,
        billingMethod: effectiveMethod,
        unitLabel: effectiveMethod === 'FIXED' ? undefined : unitLabel.trim() || undefined,
        amountCents,
        dueDay: due,
        description: description || undefined,
        isActive: true,
      });
    },
    onSuccess: () => {
      setSavedMsg('Billing configuration saved (confirmed by server).');
      setFormError(null);
      refetch();
      queryClient.invalidateQueries({ queryKey: ['houses'] });
    },
    onError: (err) => setFormError(err instanceof ApiError ? err.message : 'Unable to save billing configuration.'),
  });

  const deactivate = useMutation({
    mutationFn: (configId: string) => housesApi.deactivateBillingConfig(house._id, configId),
    onSuccess: () => {
      setSavedMsg('Charge deactivated (confirmed by server).');
      refetch();
    },
    onError: (err) => setFormError(err instanceof ApiError ? err.message : 'Unable to deactivate charge.'),
  });

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>Billing — {house.houseNumber}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          <Typography variant="body2" color="text.secondary">
            House-level charges (RENT, WATER, ELECTRICITY, OTHER). Amounts are stored in cents on the server. The backend is the source of financial truth.
          </Typography>
          {!canReach ? <Alert severity="warning">Saving billing configuration requires connectivity.</Alert> : null}
          {formError ? <Alert severity="error">{formError}</Alert> : null}
          {savedMsg ? <Alert severity="success">{savedMsg}</Alert> : null}
          {error ? <ErrorState error={error} /> : null}
          {isLoading ? <Typography variant="body2">Loading configuration…</Typography> : null}
          {configs && configs.length > 0 ? (
            <Stack spacing={1}>
              {configs.map((c) => (
                <Stack key={c._id} direction="row" justifyContent="space-between" alignItems="center" sx={{ borderBottom: '1px solid', borderColor: 'divider', py: 0.5 }}>
                  <Box>
                    <Typography variant="body2" fontWeight={600}>
                      {c.chargeType}
                      {c.billingMethod && c.billingMethod !== 'FIXED' ? ` · ${c.billingMethod}` : ''}
                      {c.isActive === false ? ' (inactive)' : ''}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {c.billingMethod === 'METERED'
                        ? `Billed from approved readings${c.unitLabel ? ` (${c.unitLabel})` : c.chargeType ? ` (${utilityUnit(c.chargeType)})` : ''}`
                        : c.billingMethod === 'MANUAL'
                          ? `Manual charge${c.unitLabel ? ` (${c.unitLabel})` : ''}`
                          : formatCents(c.amountCents)}
                      {' · '}due day {c.dueDay ?? '—'}
                      {c.frequency ? ` · ${c.frequency}` : ''}
                      {c.effectiveFrom ? ` · from ${c.effectiveFrom.slice(0, 10)}` : ''}
                      {c.effectiveTo ? ` to ${c.effectiveTo.slice(0, 10)}` : ''}
                      {c.description ? ` · ${c.description}` : ''}
                    </Typography>
                  </Box>
                  {c.isActive !== false ? (
                    <Button
                      size="small"
                      color="warning"
                      disabled={!canReach || deactivate.isPending}
                      onClick={() => {
                        setFormError(null);
                        setSavedMsg(null);
                        deactivate.mutate(c._id);
                      }}
                    >
                      Deactivate
                    </Button>
                  ) : null}
                </Stack>
              ))}
            </Stack>
          ) : (
            !isLoading && <Typography variant="body2" color="text.secondary">No house-specific charges configured yet.</Typography>
          )}
          <Typography variant="subtitle2">Add / update charge</Typography>
          <FormControl fullWidth>
            <InputLabel id="house-billing-charge-type-label">Charge type</InputLabel>
            <Select
              labelId="house-billing-charge-type-label"
              id="house-billing-charge-type"
              label="Charge type"
              value={chargeType}
              onChange={(e) => {
                const next = e.target.value as ChargeType;
                setChargeType(next);
                if (next !== 'WATER' && next !== 'ELECTRICITY') {
                  setBillingMethod('FIXED');
                  setUnitLabel('');
                }
              }}
            >
              <MenuItem value="RENT">RENT</MenuItem>
              <MenuItem value="WATER">WATER</MenuItem>
              <MenuItem value="ELECTRICITY">ELECTRICITY</MenuItem>
              <MenuItem value="OTHER">OTHER</MenuItem>
            </Select>
          </FormControl>
          <FormControl fullWidth disabled={!utilityCharge}>
            <InputLabel id="house-billing-method-label">Billing method</InputLabel>
            <Select
              labelId="house-billing-method-label"
              id="house-billing-method"
              label="Billing method"
              value={effectiveMethod}
              onChange={(e) => setBillingMethod(e.target.value as BillingMethod)}
            >
              <MenuItem value="FIXED">FIXED — recurring fixed amount</MenuItem>
              <MenuItem value="METERED" disabled={!utilityCharge}>METERED — approved readings × effective rate</MenuItem>
              <MenuItem value="MANUAL" disabled={!utilityCharge}>MANUAL — operator-assessed charge</MenuItem>
            </Select>
            <FormHelperText>
              {!utilityCharge
                ? 'Only WATER and ELECTRICITY can use metered or manual billing.'
                : effectiveMethod === 'METERED'
                  ? 'No fixed amount is stored. Charges come from approved readings and the estate utility rate in effect for the period.'
                  : effectiveMethod === 'MANUAL'
                    ? 'No fixed amount is stored. Operators record a manual utility charge for each period.'
                    : 'Recurring fixed charge each period.'}
            </FormHelperText>
          </FormControl>
          {effectiveMethod === 'FIXED' ? (
            <TextField
              label="Amount (KES)"
              value={amountKes}
              onChange={(e) => setAmountKes(e.target.value)}
              inputProps={{ inputMode: 'decimal', 'aria-label': 'Fixed charge amount in KES' }}
              fullWidth
              required
              helperText="Enter an exact amount to 2 decimal places."
            />
          ) : (
            <TextField
              label="Unit label (optional)"
              value={unitLabel}
              onChange={(e) => setUnitLabel(e.target.value)}
              fullWidth
              inputProps={{ maxLength: 40, 'aria-label': 'Utility unit label' }}
              placeholder={chargeType === 'ELECTRICITY' ? 'kWh' : 'm³'}
            />
          )}
          <TextField
            label="Due day of month (1–31)"
            value={dueDay}
            onChange={(e) => setDueDay(e.target.value)}
            inputProps={{ inputMode: 'numeric', min: 1, max: 31, 'aria-label': 'Due day of month' }}
            fullWidth
          />
          <TextField
            label="Description (optional)"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            fullWidth
            inputProps={{ maxLength: 200, 'aria-label': 'Charge description' }}
          />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Close</Button>
        <Button
          variant="contained"
          disabled={!canReach || save.isPending || (effectiveMethod === 'FIXED' && !amountKes.trim())}
          onClick={() => {
            setFormError(null);
            setSavedMsg(null);
            save.mutate();
          }}
        >
          {!canReach ? 'Offline' : save.isPending ? 'Saving…' : 'Save charge'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
