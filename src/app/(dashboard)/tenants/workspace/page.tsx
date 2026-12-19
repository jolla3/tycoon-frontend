'use client';

// Tenant account workspace. Balances, receipts, allocations, statements,
// adjustments and utility records are presented exactly as returned by
// GET /tenants/:id; gross receipts, applied rent, credit and outstanding
// charges remain separate concepts.

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert, Box, Button, Card, Checkbox, Chip, Dialog, DialogActions, DialogContent, DialogTitle,
  Divider, FormControlLabel, MenuItem, Select, Skeleton, Stack, Switch, Tab, Table, TableBody,
  TableCell, TableContainer, TableHead, TableRow, Tabs, TextField, Typography,
} from '@mui/material';
import { ArrowLeft, Gauge, Home, MessageSquare, Plus } from 'lucide-react';
import { PageHeader } from '@/components/layout/page-header';
import { FreshnessBadge } from '@/components/data-display/freshness-badge';
import { KpiCard } from '@/components/data-display/kpi-card';
import { PaymentStatusChip } from '@/components/data-display/status-chip';
import { tenantsApi } from '@/lib/api/tenants';
import { housesApi } from '@/lib/api/houses';
import { smsApi } from '@/lib/api/sms';
import { notificationSettingsApi } from '@/lib/api/notification-settings';
import { ApiError, apiErrorMessage } from '@/lib/api/client';
import { formatCents, formatMaybeCents } from '@/lib/formatting/currency';
import { openWorkspace, openScopedList, openRecordPayment, readListScopeEstate, readWorkspaceId } from '@/lib/navigation/workspace';
import { estateKeys } from '@/lib/query/keys';
import { dateFormat } from '@/lib/dates/period';
import { useCachedQuery } from '@/hooks/use-cached-query';
import { useSession } from '@/features/auth/session-context';
import { identityKeyFromUser } from '@/lib/session/local-session-marker';
import { permissions } from '@/lib/permissions/permissions';
import { useConnectivity } from '@/lib/sync/connectivity';
import { TenantMpesaLinkPanel } from '@/features/mpesa/tenant-link-panel';
import { TenantReferencePanel } from '@/features/mpesa/tenant-reference-panel';
import { TenantDepositPanel } from '@/features/deposits/deposit-panel';
import { KnownArrearsCard } from '@/features/finance/metric-card';
import { tenantAccountMetrics } from '@/features/finance/tenant-account';
import { TenantStatementsPanel } from '@/features/billing/tenant-statements-panel';
import { UtilitiesReadingsCard } from '@/features/utilities/readings-card';
import { formatMilliFixed, utilityUnit } from '@/features/utilities/utility-format';
import {
  statementSmsResultNotice,
  smsStatementLabel,
  templateLabel,
} from '@/features/sms/sms-v2';
import { WorkspaceCard, WorkspaceEmpty, WorkspaceStatusChip } from '@/features/workspaces/workspace-ui';
import type { TenantDetail, TenantUtilityTypeSummary } from '@/lib/api/tenants';

const TABS = [
  'Overview',
  'Tenancy',
  'Statements',
  'Utilities & readings',
  'Adjustments',
  'Billing history',
  'Monthly',
  'Payments',
  'Deposits & credit',
  'SMS',
  'Activity',
  'M-PESA link',
] as const;
type TenantTab = (typeof TABS)[number];

export default function TenantWorkspacePage() {
  const router = useRouter();
  const qc = useQueryClient();
  const { user } = useSession();
  const identity = user ? identityKeyFromUser(user) : 'anon';
  const canManage = user ? permissions.canManageTenants(user.role) : false;
  const [tenantId, setTenantId] = useState('');
  const [tab, setTab] = useState<TenantTab>('Overview');
  const [smsOpen, setSmsOpen] = useState(false);
  const [moveOpen, setMoveOpen] = useState(false);

  useEffect(() => {
    const id = readWorkspaceId('tenant');
    if (id) setTenantId(id);
  }, []);

  const { data: tenant, isLoading, error, freshness, cachedAt } = useCachedQuery(
    `${identity}:tenants:detail:${tenantId}`,
    ['tenant', tenantId],
    () => tenantsApi.get(tenantId),
    { enabled: Boolean(tenantId) }
  );

  if (!tenantId) {
    return (
      <Alert severity="info">
        No tenant selected.
        <Button size="small" sx={{ ml: 2 }} onClick={() => openScopedList('/tenants', readListScopeEstate(), router)}>
          Back to tenants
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
  if (error || !tenant) {
    return (
      <Alert severity="error" role="alert">
        {apiErrorMessage(error, 'Unable to load tenant workspace.')}
        <Button size="small" sx={{ ml: 2 }} onClick={() => openScopedList('/tenants', readListScopeEstate(), router)}>
          Back
        </Button>
      </Alert>
    );
  }

  const t = tenant as TenantDetail;
  const f = t.financials;
  const a = t.account;
  const currentTenancy = t.currentTenancy ?? t.tenancies?.find((row) => row.isCurrent) ?? null;
  const smsOptOut = t.smsPreference?.smsOptOut ?? Boolean(t.smsOptOut);
  const metricByKey = Object.fromEntries(tenantAccountMetrics(a).map((metric) => [metric.key, metric.value]));
  const utilitySummary = t.utilitySummary;
  const tenancyHouseId = currentTenancy?.houseId ?? t.house?._id ?? null;
  const tenancyHouseNumber = currentTenancy?.houseNumber ?? t.house?.houseNumber ?? null;

  return (
    <>
      <PageHeader
        title={t.name}
        description={[t.phone || 'No phone', t.estate?.name, tenancyHouseNumber ? `House ${tenancyHouseNumber}` : null].filter(Boolean).join(' · ')}
        actions={
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
            {canManage ? (
              <Button
                size="small"
                variant="contained"
                startIcon={<Plus size={16} />}
                onClick={() => openRecordPayment(t.estate?._id ?? null, t._id, router)}
              >
                Record payment
              </Button>
            ) : null}
            {canManage ? (
              <Button size="small" variant="outlined" startIcon={<MessageSquare size={16} />} onClick={() => setSmsOpen(true)}>
                Send statement SMS
              </Button>
            ) : null}
            {canManage && t.status === 'active' ? (
              <Button size="small" variant="outlined" onClick={() => setMoveOpen(true)}>
                Move house
              </Button>
            ) : null}
            {tenancyHouseId ? (
              <Button size="small" variant="outlined" onClick={() => openWorkspace('house', tenancyHouseId, router)}>House</Button>
            ) : null}
            {t.estate ? (
              <Button size="small" variant="outlined" onClick={() => openWorkspace('estate', t.estate!._id, router)}>Estate</Button>
            ) : null}
            <Button
              startIcon={<ArrowLeft size={16} />}
              variant="outlined"
              size="small"
              onClick={() => openScopedList('/tenants', t.estate?._id ?? null, router)}
            >
              All tenants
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
          label="Tenant status"
          value={<WorkspaceStatusChip status={t.status} label={t.status === 'active' ? 'Active' : undefined} />}
          note={smsOptOut ? 'SMS opted out' : 'SMS enabled'}
        />
        <KpiCard
          label="Money received (gross)"
          value={metricByKey.received ?? formatMaybeCents(a?.receivedCents)}
          note="Gross receipts, including opening surplus"
        />
        <KpiCard
          label="Total billed"
          value={metricByKey.billed ?? formatMaybeCents(a?.billedCents)}
          note="Charges across this tenant's tenancies"
        />
        <KpiCard
          label="Applied to rent"
          value={metricByKey.applied ?? formatMaybeCents(a?.appliedToRentCents)}
          note={`Includes existing credit applied ${formatCents(a?.appliedFromCreditCents ?? 0)}`}
          accent="success"
        />
        <KpiCard
          label="Outstanding charges"
          value={metricByKey.outstanding ?? formatMaybeCents(a?.outstandingCents)}
          accent={(a?.outstandingCents ?? 0) > 0 ? 'warning' : 'success'}
        />
        <KpiCard
          label="Available credit"
          value={metricByKey.credit ?? formatMaybeCents(a?.creditCents)}
          note="Tenant ledger credit, not a receipt"
        />
        <KpiCard
          label="Net position"
          value={metricByKey.net ?? 'Not available'}
          note="Available credit minus outstanding charges"
        />
        <KpiCard
          label="Overdue open charges"
          value={formatMaybeCents(f?.overdueCents)}
          accent={(f?.overdueCents ?? 0) > 0 ? 'error' : 'neutral'}
        />
        <KnownArrearsCard
          label="Known ledger arrears"
          knownArrearsCents={f?.knownArrearsCents}
          verifiedFullObligation={f?.verifiedFullObligation}
        />
      </Box>

      {f && !f.verifiedFullObligation ? (
        <Alert severity="info" sx={{ mb: 2 }}>
          Known ledger arrears are a lower bound: earlier history for this tenant has not been verified, so the true obligation may be higher.
        </Alert>
      ) : null}

      <Tabs
        value={tab}
        onChange={(_, value: TenantTab) => setTab(value)}
        sx={{ mb: 2, borderBottom: '1px solid', borderColor: 'divider' }}
        variant="scrollable"
        aria-label="Tenant workspace sections"
      >
        {TABS.map((label) => <Tab key={label} value={label} label={label} />)}
      </Tabs>

      {tab === 'Overview' && (
        <Stack spacing={2}>
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: { xs: '1fr', lg: 'repeat(3, minmax(0, 1fr))' },
              gap: 2,
              alignItems: 'start',
            }}
          >
            <WorkspaceCard title="Identity & contact" description="Tenant record and current account settings.">
              <Stack spacing={1} divider={<Divider flexItem />}>
                <InfoRow label="Name" value={t.name} />
                <InfoRow label="Phone" value={t.phone || 'Not recorded'} />
                <InfoRow label="Status" value={<WorkspaceStatusChip status={t.status} label={t.status === 'active' ? 'Active' : undefined} />} />
                <InfoRow label="Estate" value={t.estate ? t.estate.name : 'Not available'} />
                <InfoRow label="Move-in date" value={t.moveInDate ? dateFormat(t.moveInDate, 'DD MMM YYYY') : 'Not recorded'} />
                <InfoRow label="Move-out date" value={t.moveOutDate ? dateFormat(t.moveOutDate, 'DD MMM YYYY') : '—'} />
                <InfoRow
                  label="SMS preference"
                  value={smsOptOut
                    ? `Opted out${t.smsPreference?.smsOptOutAt ?? t.smsOptOutAt ? ` since ${dateFormat((t.smsPreference?.smsOptOutAt ?? t.smsOptOutAt)!, 'DD MMM YYYY')}` : ''}`
                    : 'SMS allowed'}
                />
              </Stack>
            </WorkspaceCard>

            <WorkspaceCard
              title="Current tenancy"
              description="Active occupancy and property linkage."
              actions={tenancyHouseId ? (
                <Button size="small" variant="outlined" onClick={() => openWorkspace('house', tenancyHouseId, router)}>Open house</Button>
              ) : undefined}
            >
              {currentTenancy ? (
                <Stack spacing={1}>
                  <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                    <Typography fontWeight={600} component="span">House {currentTenancy.houseNumber || tenancyHouseNumber || '—'}</Typography>
                    <WorkspaceStatusChip status={currentTenancy.status} />
                  </Stack>
                  <Typography variant="body2" color="text.secondary">
                    {dateFormat(currentTenancy.startAt, 'DD MMM YYYY')} – {currentTenancy.endAt ? dateFormat(currentTenancy.endAt, 'DD MMM YYYY') : 'present'}
                  </Typography>
                  {t.house?.status ? (
                    <Typography variant="caption" color="text.secondary" component="div">
                      House status: {t.house.status}
                    </Typography>
                  ) : null}
                  {currentTenancy.closeReason ? (
                    <Typography variant="caption" color="text.secondary" component="div">Close reason: {currentTenancy.closeReason}</Typography>
                  ) : null}
                </Stack>
              ) : (
                <WorkspaceEmpty>No active tenancy. Previous tenancies remain available under Tenancy.</WorkspaceEmpty>
              )}
              <Stack direction="row" spacing={1} sx={{ mt: 1.5 }} flexWrap="wrap" useFlexGap>
                <Button size="small" variant="outlined" onClick={() => setTab('Tenancy')}>Tenancy history ({t.tenancies?.length ?? 0})</Button>
                <Button size="small" variant="outlined" onClick={() => setTab('Statements')}>Statements</Button>
              </Stack>
            </WorkspaceCard>

            <WorkspaceCard title="Account standing" description="Source and coverage of the financial figures above.">
              <Stack spacing={1} divider={<Divider flexItem />}>
                <InfoRow label="Current period" value={f?.currentPeriod ?? 'Not available'} />
                <InfoRow label="Oldest unpaid period" value={f?.oldestUnpaidPeriod ?? 'None'} />
                <InfoRow label="Balance source" value={f?.balanceSource ? f.balanceSource.replaceAll('_', ' ') : 'Not available'} />
                <InfoRow label="Overdue open charges" value={formatMaybeCents(f?.overdueCents)} />
                <InfoRow label="Known ledger arrears" value={formatMaybeCents(f?.knownArrearsCents)} />
              </Stack>
              <Alert severity={f?.verifiedFullObligation ? 'success' : 'info'} sx={{ mt: 1.5 }}>
                {f?.verifiedFullObligation
                  ? 'Ledger coverage verifies the full tenancy obligation.'
                  : 'Known arrears are a lower bound because earlier history has not been verified.'}
              </Alert>
            </WorkspaceCard>
          </Box>

          <WorkspaceCard
            title="Utilities snapshot"
            description="Utility charges and reading activity linked to this tenant's tenancies."
            actions={<Button size="small" variant="outlined" onClick={() => setTab('Utilities & readings')}>Open utilities</Button>}
          >
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', md: 'repeat(4, minmax(0, 1fr))' },
                gap: 1.5,
              }}
            >
              <InfoTile label="Utility billed (all periods)" value={formatMaybeCents(utilitySummary?.billedCents)} />
              <InfoTile label="Utility paid (all periods)" value={formatMaybeCents(utilitySummary?.paidCents)} />
              <InfoTile label="Utility outstanding (all periods)" value={formatMaybeCents(utilitySummary?.outstandingCents)} />
              <InfoTile label="Readings (all periods)" value={`${utilitySummary?.approvedReadingCount ?? 0} approved`} hint={`${utilitySummary?.pendingReadingCount ?? 0} pending`} />
            </Box>
          </WorkspaceCard>
        </Stack>
      )}

      {tab === 'Tenancy' && (
        <Stack spacing={2}>
          <WorkspaceCard title="Current tenancy" description="The occupancy record currently linking this tenant to a house.">
            {currentTenancy ? (
              <Stack spacing={1} divider={<Divider flexItem />}>
                <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                  <Typography fontWeight={600}>House {currentTenancy.houseNumber || '—'}</Typography>
                  <WorkspaceStatusChip status={currentTenancy.status} />
                  {!currentTenancy.houseActive && currentTenancy.houseActive !== undefined ? (
                    <Chip size="small" label="House inactive" color="warning" variant="outlined" />
                  ) : null}
                </Stack>
                <Typography variant="body2" color="text.secondary">
                  {dateFormat(currentTenancy.startAt, 'DD MMM YYYY')} – {currentTenancy.endAt ? dateFormat(currentTenancy.endAt, 'DD MMM YYYY') : 'present'}
                </Typography>
                {currentTenancy.houseId ? (
                  <Box>
                    <Button size="small" variant="outlined" startIcon={<Home size={14} />} onClick={() => openWorkspace('house', currentTenancy.houseId, router)}>
                      Open house workspace
                    </Button>
                  </Box>
                ) : null}
              </Stack>
            ) : (
              <WorkspaceEmpty>No active tenancy.</WorkspaceEmpty>
            )}
          </WorkspaceCard>

          <WorkspaceCard title={`Tenancy history (${t.tenancies?.length ?? 0})`} description="Active and closed tenancies for this tenant, newest first.">
            {(t.tenancies ?? []).length === 0 ? (
              <WorkspaceEmpty>No tenancies recorded.</WorkspaceEmpty>
            ) : (
              <TableContainer>
                <Table size="small" aria-label="Tenant tenancy history">
                  <TableHead>
                    <TableRow>
                      <TableCell>House</TableCell>
                      <TableCell>Status</TableCell>
                      <TableCell>Start</TableCell>
                      <TableCell>End</TableCell>
                      <TableCell>Close reason</TableCell>
                      <TableCell align="right">Action</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {t.tenancies!.map((row) => (
                      <TableRow key={row._id}>
                        <TableCell>
                          {row.houseNumber ? `House ${row.houseNumber}` : '—'}
                          {row.houseStatus ? (
                            <Typography variant="caption" color="text.secondary" component="div">House {row.houseStatus}</Typography>
                          ) : null}
                        </TableCell>
                        <TableCell><WorkspaceStatusChip status={row.status} /></TableCell>
                        <TableCell>{dateFormat(row.startAt, 'DD MMM YYYY')}</TableCell>
                        <TableCell>{row.endAt ? dateFormat(row.endAt, 'DD MMM YYYY') : '—'}</TableCell>
                        <TableCell>{row.closeReason || '—'}</TableCell>
                        <TableCell align="right">
                          {row.houseId ? (
                            <Button size="small" variant="text" onClick={() => openWorkspace('house', row.houseId, router)}>Open house</Button>
                          ) : '—'}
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

      {tab === 'Statements' && <TenantStatementsPanel tenantId={tenantId} canManage={canManage} />}

      {tab === 'Utilities & readings' && (
        <Stack spacing={2}>
          <WorkspaceCard
            title="Utility account"
            description="Utility charges and readings linked to this tenant's tenancies."
            actions={
              tenancyHouseId ? (
                <Button size="small" variant="outlined" onClick={() => openWorkspace('house', tenancyHouseId, router)}>
                  House utility workspace
                </Button>
              ) : undefined
            }
          >
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', md: 'repeat(4, minmax(0, 1fr))' },
                gap: 1.5,
              }}
            >
              <InfoTile label="Utility billed (all periods)" value={formatMaybeCents(utilitySummary?.billedCents)} />
              <InfoTile label="Utility paid (all periods)" value={formatMaybeCents(utilitySummary?.paidCents)} />
              <InfoTile label="Utility outstanding (all periods)" value={formatMaybeCents(utilitySummary?.outstandingCents)} />
              <InfoTile label="Readings status (all periods)" value={`${utilitySummary?.approvedReadingCount ?? 0} approved`} hint={`${utilitySummary?.pendingReadingCount ?? 0} pending`} />
            </Box>
            {utilitySummary?.currentPeriod ? (
              <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 1 }}>
                Current period {utilitySummary.currentPeriod.period}: billed {formatCents(utilitySummary.currentPeriod.billedCents)} · paid {formatCents(utilitySummary.currentPeriod.paidCents)} · outstanding {formatCents(utilitySummary.currentPeriod.outstandingCents)} · {utilitySummary.currentPeriod.chargeCount} utility charge{utilitySummary.currentPeriod.chargeCount === 1 ? '' : 's'}.
              </Typography>
            ) : null}
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: { xs: '1fr', lg: 'repeat(3, minmax(0, 1fr))' },
                gap: 1.5,
                mt: 1.5,
                alignItems: 'stretch',
              }}
            >
              <TenantUtilityTypeCard type="WATER" row={utilitySummary?.byType?.WATER} />
              <TenantUtilityTypeCard type="ELECTRICITY" row={utilitySummary?.byType?.ELECTRICITY} />
              <TenantOtherChargesCard other={utilitySummary?.other} />
            </Box>
            <Alert severity="info" sx={{ mt: 1.5 }}>
              Only WATER and ELECTRICITY are utilities. OTHER charges are non-utility and kept separate. Readings are
              recorded per house and period; approved readings feed metered utility charges at the estate rate effective
              for that period. Pending readings do not affect bills until approved.
            </Alert>
          </WorkspaceCard>

          <WorkspaceCard title={`Utility charges (${t.utilityCharges?.length ?? 0})`} description="Utility charges attributed to this tenant.">
            {(t.utilityCharges ?? []).length === 0 ? (
              <WorkspaceEmpty>No utility charges recorded for this tenant.</WorkspaceEmpty>
            ) : (
              <TableContainer>
                <Table size="small" aria-label="Tenant utility charges">
                  <TableHead>
                    <TableRow>
                      <TableCell>Period</TableCell>
                      <TableCell>Charge</TableCell>
                      <TableCell>Method</TableCell>
                      <TableCell align="right">Net due</TableCell>
                      <TableCell align="right">Paid</TableCell>
                      <TableCell align="right">Balance</TableCell>
                      <TableCell>Status</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {t.utilityCharges!.map((charge) => (
                      <TableRow key={charge._id}>
                        <TableCell>{charge.period}</TableCell>
                        <TableCell>
                          <Typography variant="body2" fontWeight={600}>{charge.chargeType}</Typography>
                          {charge.description ? (
                            <Typography variant="caption" color="text.secondary" component="div">{charge.description}</Typography>
                          ) : null}
                        </TableCell>
                        <TableCell>
                          {charge.billingMethod}
                          {charge.consumptionMilli != null
                            ? ` · ${formatMilliFixed(charge.consumptionMilli)} ${charge.unitLabel ?? utilityUnit(charge.utilityType)}`
                            : ''}
                        </TableCell>
                        <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{formatCents(charge.netDueCents)}</TableCell>
                        <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{formatCents(charge.amountPaidCents)}</TableCell>
                        <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{formatCents(charge.balanceCents)}</TableCell>
                        <TableCell><WorkspaceStatusChip status={charge.status} /></TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            )}
          </WorkspaceCard>

          <WorkspaceCard
            title={`Other (non-utility) charges (${t.otherCharges?.length ?? 0})`}
            description="OTHER charges such as litter or service fees. These are not WATER or ELECTRICITY utilities."
          >
            {(t.otherCharges ?? []).length === 0 ? (
              <WorkspaceEmpty>No non-utility OTHER charges recorded for this tenant.</WorkspaceEmpty>
            ) : (
              <TableContainer>
                <Table size="small" aria-label="Tenant other charges">
                  <TableHead>
                    <TableRow>
                      <TableCell>Period</TableCell>
                      <TableCell>Charge</TableCell>
                      <TableCell>Method</TableCell>
                      <TableCell align="right">Net due</TableCell>
                      <TableCell align="right">Paid</TableCell>
                      <TableCell align="right">Balance</TableCell>
                      <TableCell>Status</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {t.otherCharges!.map((charge) => (
                      <TableRow key={charge._id}>
                        <TableCell>{charge.period}</TableCell>
                        <TableCell>
                          <Typography variant="body2" fontWeight={600}>{charge.chargeType}</Typography>
                          {charge.description ? (
                            <Typography variant="caption" color="text.secondary" component="div">{charge.description}</Typography>
                          ) : null}
                        </TableCell>
                        <TableCell>{charge.billingMethod}</TableCell>
                        <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{formatCents(charge.netDueCents)}</TableCell>
                        <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{formatCents(charge.amountPaidCents)}</TableCell>
                        <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{formatCents(charge.balanceCents)}</TableCell>
                        <TableCell><WorkspaceStatusChip status={charge.status} /></TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            )}
          </WorkspaceCard>

          <WorkspaceCard title={`Utility readings (${t.utilityReadings?.length ?? 0})`} description="Readings recorded against this tenant's tenancies.">
            {(t.utilityReadings ?? []).length === 0 ? (
              <WorkspaceEmpty>No utility readings recorded for this tenant.</WorkspaceEmpty>
            ) : (
              <TableContainer>
                <Table size="small" aria-label="Tenant utility readings">
                  <TableHead>
                    <TableRow>
                      <TableCell>Period</TableCell>
                      <TableCell>House</TableCell>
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
                    {t.utilityReadings!.map((reading) => (
                      <TableRow key={reading._id}>
                        <TableCell>{reading.period}</TableCell>
                        <TableCell>
                          {reading.houseNumber ? `House ${reading.houseNumber}` : '—'}
                        </TableCell>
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
                        <TableCell sx={{ whiteSpace: 'nowrap' }}>{dateFormat(reading.readingAt ?? reading.createdAt ?? '', 'DD MMM YYYY')}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            )}
          </WorkspaceCard>

          {tenancyHouseId ? (
            <UtilitiesReadingsCard
              houseId={tenancyHouseId}
              estateId={t.estateId}
              canManage={canManage}
            />
          ) : (
            <Alert severity="warning">This tenant has no linked house, so house reading approvals cannot be shown.</Alert>
          )}
        </Stack>
      )}

      {tab === 'Adjustments' && (
        <WorkspaceCard
          title={`Charge adjustments (${t.adjustments?.length ?? 0})`}
          description="Append-only adjustments applied to this tenant's rent charges. Credit portions are carried according to the backend allocation."
        >
          {(t.adjustments ?? []).length === 0 ? (
            <WorkspaceEmpty>No charge adjustments recorded for this tenant.</WorkspaceEmpty>
          ) : (
            <TableContainer>
              <Table size="small" aria-label="Tenant charge adjustments">
                <TableHead>
                  <TableRow>
                    <TableCell>Date</TableCell>
                    <TableCell>Period</TableCell>
                    <TableCell>Direction</TableCell>
                    <TableCell>Reason</TableCell>
                    <TableCell align="right">Amount</TableCell>
                    <TableCell align="right">Applied to charge</TableCell>
                    <TableCell align="right">Credit carried</TableCell>
                    <TableCell>Status</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {t.adjustments!.map((adjustment) => (
                    <TableRow key={adjustment._id}>
                      <TableCell sx={{ whiteSpace: 'nowrap' }}>{adjustment.createdAt ? dateFormat(adjustment.createdAt, 'DD MMM YYYY') : '—'}</TableCell>
                      <TableCell>{adjustment.period}</TableCell>
                      <TableCell>
                        <Chip
                          size="small"
                          variant="outlined"
                          label={adjustment.direction}
                          color={adjustment.direction === 'CREDIT' ? 'success' : 'warning'}
                        />
                      </TableCell>
                      <TableCell>
                        {adjustment.reasonCode.replaceAll('_', ' ')}
                        {adjustment.note ? (
                          <Typography variant="caption" color="text.secondary" component="div">{adjustment.note}</Typography>
                        ) : null}
                      </TableCell>
                      <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{formatCents(adjustment.amountCents)}</TableCell>
                      <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{formatCents(adjustment.appliedChargeCents)}</TableCell>
                      <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{formatCents(adjustment.creditCarryCents)}</TableCell>
                      <TableCell><WorkspaceStatusChip status={adjustment.status} /></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </WorkspaceCard>
      )}

      {tab === 'Billing history' && (
        <WorkspaceCard
          title={`Billing history (${t.billingHistory?.length ?? 0})`}
          description="Rent and utility charges attributed to this tenant, newest first."
        >
          {(t.billingHistory ?? []).length === 0 ? (
            <WorkspaceEmpty>No billing history.</WorkspaceEmpty>
          ) : (
            <Stack spacing={1.5} divider={<Divider flexItem />}>
              {t.billingHistory!.map((charge) => (
                <Box key={charge._id}>
                  <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                    <Typography fontWeight={600}>{charge.period} · {charge.chargeType}</Typography>
                    <WorkspaceStatusChip status={charge.status} />
                  </Stack>
                  <Typography variant="caption" color="text.secondary" component="div">
                    {charge.description ? `${charge.description} · ` : ''}
                    {charge.billingMethod ?? 'FIXED'}
                    {charge.utilityType ? ` ${charge.utilityType}` : ''}
                    {charge.unitLabel ? ` (${charge.unitLabel})` : charge.utilityType ? ` (${utilityUnit(charge.utilityType)})` : ''}
                  </Typography>
                  <Typography variant="caption" color="text.secondary" component="div">
                    Due {formatCents(charge.amountDueCents)}
                    {charge.adjustmentCents ? ` · Adjustments ${formatCents(charge.adjustmentCents)}` : ''}
                    {charge.netDueCents != null ? ` · Net due ${formatCents(charge.netDueCents)}` : ''}
                    {' '}· Paid {formatCents(charge.amountPaidCents)} · Balance {formatCents(charge.balanceCents)}
                    {charge.dueDate ? ` · Due date ${dateFormat(charge.dueDate, 'DD MMM YYYY')}` : ''}
                  </Typography>
                  {charge.billingMethod === 'METERED' && charge.consumptionMilli != null ? (
                    <Typography variant="caption" color="text.secondary" component="div">
                      Consumption {formatMilliFixed(charge.consumptionMilli)} {charge.unitLabel ?? utilityUnit(charge.utilityType)}
                      {charge.readingMilli != null ? ` · Reading ${formatMilliFixed(charge.readingMilli)}` : ''}
                      {charge.previousReadingMilli != null ? ` · Previous ${formatMilliFixed(charge.previousReadingMilli)}` : ''}
                      {charge.rateMilliCentsPerUnit != null ? ' · Rate snapshot recorded' : ''}
                      {charge.rateEffectiveFromPeriod ? ` (from ${charge.rateEffectiveFromPeriod}${charge.rateVersion ? `, v${charge.rateVersion}` : ''})` : ''}
                    </Typography>
                  ) : null}
                </Box>
              ))}
            </Stack>
          )}
        </WorkspaceCard>
      )}

      {tab === 'Monthly' && (
        <WorkspaceCard title="Monthly charge history" description="Billed, paid and outstanding charge totals by period.">
          {(t.monthly ?? []).length === 0 ? (
            <WorkspaceEmpty>No monthly charge rows yet.</WorkspaceEmpty>
          ) : (
            <TableContainer>
              <Table size="small" aria-label="Tenant monthly charge history">
                <TableHead>
                  <TableRow>
                    <TableCell>Month</TableCell>
                    <TableCell align="right">Billed</TableCell>
                    <TableCell align="right">Paid</TableCell>
                    <TableCell align="right">Outstanding</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {t.monthly!.map((row) => (
                    <TableRow key={row.period}>
                      <TableCell>{row.period}</TableCell>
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
      )}

      {tab === 'Payments' && (
        <WorkspaceCard
          title={`Payment history (${t.paymentHistory?.length ?? 0})`}
          description="Gross receipts, rent allocations, credit applied and new credit created. Each receipt appears once."
          actions={<Button size="small" variant="outlined" onClick={() => openScopedList('/payments', t.estateId, router)}>Open Money In</Button>}
        >
          {(t.paymentHistory ?? []).length === 0 ? (
            <WorkspaceEmpty>
              No payments received.{a && a.creditCents > 0 ? ' This tenant still holds credit: see the ledger-based figures above.' : ''}
            </WorkspaceEmpty>
          ) : (
            <Stack spacing={1.5} divider={<Divider flexItem />}>
              {t.paymentHistory!.map((row) => (
                <Box key={`${row.kind}:${row.id}`}>
                  <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                    <Typography fontWeight={600}>{formatCents(row.grossCents)} received</Typography>
                    <PaymentStatusChip status={row.status as never} />
                    {row.reference ? <Chip size="small" variant="outlined" label={row.reference} /> : null}
                  </Stack>
                  <Typography variant="caption" color="text.secondary" component="div">
                    {row.paymentDateLocal ?? (row.paymentDate ? dateFormat(row.paymentDate, 'DD MMM YYYY') : '—')}
                    {row.houseNumber ? ` · House ${row.houseNumber}` : ''}
                    {row.tenderMethod ? ` · ${row.tenderMethod}` : ''}
                    {row.origin ? ` · ${row.origin}` : ''}
                  </Typography>
                  <Typography variant="caption" color="text.secondary" component="div">
                    Applied to rent {formatCents(row.appliedToRentCents)} · New credit {formatCents(row.newCreditCents)}
                    {row.appliedFromCreditCents > 0 ? ` · Existing credit also applied ${formatCents(row.appliedFromCreditCents)} (not part of this receipt)` : ''}
                  </Typography>
                  {(row.allocations ?? []).length > 0 ? (
                    <Stack spacing={0.5} sx={{ mt: 0.75 }}>
                      {row.allocations!.map((allocation, index) => (
                        <Typography
                          key={`${allocation.rentChargeId}:${index}`}
                          variant="caption"
                          color="text.secondary"
                          component="div"
                        >
                          → {allocation.chargeType} {allocation.period} · {formatCents(allocation.amountCents)} allocated
                        </Typography>
                      ))}
                    </Stack>
                  ) : (
                    <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 0.5 }}>
                      No rent-charge allocations recorded for this receipt; excess is shown as credit.
                    </Typography>
                  )}
                </Box>
              ))}
            </Stack>
          )}
        </WorkspaceCard>
      )}

      {tab === 'Deposits & credit' && <TenantDepositPanel tenantId={tenantId} />}

      {tab === 'SMS' && <TenantSmsTab tenant={t} canManage={canManage} onOpenStatementSms={() => setSmsOpen(true)} />}

      {tab === 'Activity' && (
        <WorkspaceCard title="Recent activity" description="Audit events for this tenant.">
          {(t.activity ?? []).length === 0 ? (
            <WorkspaceEmpty>No activity recorded.</WorkspaceEmpty>
          ) : (
            <Stack spacing={1.25} divider={<Divider flexItem />}>
              {t.activity!.map((activity, index) => (
                <Box key={index}>
                  <Typography fontWeight={600} variant="body2">{activity.action.replaceAll('_', ' ')}</Typography>
                  {activity.description ? (
                    <Typography variant="caption" color="text.secondary" component="div">{activity.description}</Typography>
                  ) : null}
                  {activity.createdAt ? (
                    <Typography variant="caption" color="text.secondary" component="div">
                      {dateFormat(activity.createdAt, 'DD MMM YYYY HH:mm')}
                    </Typography>
                  ) : null}
                </Box>
              ))}
            </Stack>
          )}
        </WorkspaceCard>
      )}

      {tab === 'M-PESA link' && (
        <Stack spacing={2}>
          <WorkspaceCard title="M-PESA payment link" description="Registration and payment-link context for this tenant.">
            <TenantReferencePanel tenantId={tenantId} />
          </WorkspaceCard>
          <TenantMpesaLinkPanel tenantId={tenantId} />
        </Stack>
      )}

      {smsOpen ? (
        <SendStatementSmsDialog
          tenantId={tenantId}
          tenantName={t.name}
          smsOptOut={smsOptOut}
          onClose={() => setSmsOpen(false)}
          onSent={() => {
            qc.invalidateQueries({ queryKey: ['tenant', tenantId] });
            qc.invalidateQueries({ queryKey: ['sms'] });
          }}
        />
      ) : null}
      {moveOpen ? (
        <MoveTenantDialog
          tenant={t}
          onClose={() => setMoveOpen(false)}
          onMoved={() => {
            qc.invalidateQueries({ queryKey: ['tenant', tenantId] });
            qc.invalidateQueries({ queryKey: ['tenants'] });
            qc.invalidateQueries({ queryKey: ['house-billing-account'] });
            setMoveOpen(false);
          }}
        />
      ) : null}
    </>
  );
}

function TenantUtilityTypeCard({ type, row }: { type: 'WATER' | 'ELECTRICITY'; row?: TenantUtilityTypeSummary }) {
  const unit = utilityUnit(type);
  const billed = row?.billedCents ?? 0;
  const paid = row?.paidCents ?? 0;
  const outstanding = row?.outstandingCents ?? 0;
  const chargeCount = row?.chargeCount ?? 0;
  const approved = row?.approvedReadings ?? 0;
  const pending = row?.pendingReadings ?? 0;
  const rejected = row?.rejectedReadings ?? 0;
  const readingCount = row?.readingCount ?? 0;
  return (
    <Box sx={{ p: 1.75, border: '1px solid', borderColor: 'divider', borderRadius: 2, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}>
      <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
        <Typography variant="subtitle2" component="h3" fontWeight={700}>{type}</Typography>
        <Chip size="small" label={unit} variant="outlined" />
        <Typography variant="caption" color="text.secondary">Utility · all periods</Typography>
      </Stack>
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
      {pending > 0 ? (
        <Alert severity="info">
          {pending} {type} reading{pending === 1 ? '' : 's'} awaiting approval. Pending readings do not affect bills until approved.
        </Alert>
      ) : null}
      {chargeCount === 0 && readingCount === 0 ? (
        <Typography variant="caption" color="text.secondary" component="div">
          No {type} charges or readings recorded for this tenant.
        </Typography>
      ) : null}
    </Box>
  );
}

function TenantOtherChargesCard({
  other,
}: {
  other?: {
    chargeType: string;
    billedCents: number;
    paidCents: number;
    outstandingCents: number;
    chargeCount: number;
  };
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
        <Typography variant="caption" color="text.secondary">All periods</Typography>
      </Stack>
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
          No non-utility OTHER charges recorded for this tenant.
        </Typography>
      ) : null}
    </Box>
  );
}

function InfoRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={2}>
      <Typography variant="body2" color="text.secondary">{label}</Typography>
      <Box sx={{ textAlign: 'right', minWidth: 0 }}>
        {typeof value === 'string' || typeof value === 'number'
          ? <Typography variant="body2" fontWeight={600}>{value}</Typography>
          : value}
      </Box>
    </Stack>
  );
}

function InfoTile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Box sx={{ p: 1.5, borderRadius: 2, border: '1px solid', borderColor: 'divider', bgcolor: '#F8FAFC', minWidth: 0 }}>
      <Typography variant="caption" color="text.secondary" component="div">{label}</Typography>
      <Typography fontWeight={700} sx={{ fontVariantNumeric: 'tabular-nums', overflowWrap: 'anywhere' }}>{value}</Typography>
      {hint ? <Typography variant="caption" color="text.secondary" component="div">{hint}</Typography> : null}
    </Box>
  );
}

function TenantSmsTab({
  tenant,
  canManage,
  onOpenStatementSms,
}: {
  tenant: TenantDetail;
  canManage: boolean;
  onOpenStatementSms: () => void;
}) {
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const preference = useMutation({
    mutationFn: (smsOptOut: boolean) => notificationSettingsApi.updateTenantPreference(tenant._id, { smsOptOut }),
    onSuccess: () => {
      setError(null);
      qc.invalidateQueries({ queryKey: ['tenant', tenant._id] });
      qc.invalidateQueries({ queryKey: ['notification-settings'] });
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : 'Unable to update SMS preference.'),
  });

  return (
    <Stack spacing={2}>
      <Card sx={{ p: 2 }}>
        <Typography variant="subtitle1" component="h3" gutterBottom>SMS preferences</Typography>
        {error ? <Alert severity="error" role="alert" sx={{ mb: 1 }}>{error}</Alert> : null}
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems={{ sm: 'center' }} justifyContent="space-between">
          <Box>
            <Typography variant="body2">Statement and billing SMS for this tenant</Typography>
            <Typography variant="caption" color="text.secondary">
              {tenant.smsOptOut
                ? `Opted out${tenant.smsOptOutAt ? ` since ${dateFormat(tenant.smsOptOutAt, 'DD MMM YYYY')}` : ''}. Billing SMS will be suppressed.`
                : 'Not opted out. Billing SMS is allowed subject to delivery controls.'}
            </Typography>
          </Box>
          <FormControlLabel
            control={
              <Switch
                checked={Boolean(tenant.smsOptOut)}
                onChange={(e) => preference.mutate(e.target.checked)}
                disabled={!canManage || preference.isPending}
                inputProps={{ 'aria-label': 'Tenant SMS opt-out', role: 'switch' }}
              />
            }
            label={tenant.smsOptOut ? 'Opted out' : 'SMS enabled'}
          />
        </Stack>
        {!canManage ? (
          <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 0.5 }}>
            Only owners and admins can change SMS preferences.
          </Typography>
        ) : null}
      </Card>
      <Card sx={{ p: 2 }}>
        <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" useFlexGap sx={{ mb: 1 }}>
          <Typography variant="subtitle1" component="h3">SMS history ({tenant.smsHistory?.length ?? 0})</Typography>
          {canManage ? (
            <Button size="small" variant="outlined" startIcon={<MessageSquare size={14} />} onClick={onOpenStatementSms}>
              Send statement SMS
            </Button>
          ) : null}
        </Stack>
        {(tenant.smsHistory ?? []).length === 0 ? <Typography color="text.secondary">No SMS history.</Typography> : (
          <Stack spacing={1} divider={<Divider />}>
            {tenant.smsHistory!.map((m) => {
              const statement = smsStatementLabel(m);
              return (
                <Box key={m._id}>
                  <Stack direction="row" spacing={0.75} alignItems="center" flexWrap="wrap" useFlexGap sx={{ mb: 0.5 }}>
                    <Chip size="small" label={m.status} variant="outlined" />
                    <Chip size="small" label={templateLabel(m.type)} variant="outlined" />
                    {m.segmentCount != null ? <Chip size="small" label={`${m.segmentCount} segment(s)`} variant="outlined" /> : null}
                    {m.createdAt ? <Typography variant="caption" color="text.secondary">{dateFormat(m.createdAt, 'DD MMM YYYY HH:mm')}</Typography> : null}
                  </Stack>
                  {statement ? (
                    <Typography variant="caption" color="text.secondary" component="div">{statement}</Typography>
                  ) : null}
                  <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                    {m.message}
                  </Typography>
                  {m.dispatchMode === 'SUPPRESSED' ? (
                    <Typography variant="caption" color="warning.main" component="div">Saved for review. SMS sending is disabled; this message was not sent.</Typography>
                  ) : null}
                  {m.failureReason && (m.status === 'failed' || m.status === 'unknown') ? (
                    <Typography variant="caption" color="error.main" component="div">
                      Delivery {m.status}: {m.failureReason}
                    </Typography>
                  ) : null}
                </Box>
              );
            })}
          </Stack>
        )}
      </Card>
    </Stack>
  );
}

function SendStatementSmsDialog({
  tenantId,
  tenantName,
  smsOptOut,
  onClose,
  onSent,
}: {
  tenantId: string;
  tenantName: string;
  smsOptOut: boolean;
  onClose: () => void;
  onSent: () => void;
}) {
  const [period, setPeriod] = useState('');
  const [forceResend, setForceResend] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const connectivity = useConnectivity();
  const canReachServer = connectivity.state === 'online' || connectivity.state === 'syncing' || connectivity.state === 'sync-error';

  const send = useMutation({
    mutationFn: () => {
      if (period.trim() && !/^\d{4}-(0[1-9]|1[0-2])$/.test(period.trim())) {
        throw new Error('Period must use YYYY-MM');
      }
      return smsApi.sendStatement({
        tenantId,
        period: period.trim() || undefined,
        forceResend,
      });
    },
    onSuccess: (result) => {
      setError(null);
      setNotice(statementSmsResultNotice(result));
      onSent();
    },
    onError: (err) => {
      setNotice(null);
      setError(err instanceof ApiError ? err.message : err instanceof Error ? err.message : 'Unable to queue statement SMS.');
    },
  });

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs" aria-labelledby="send-statement-sms-title">
      <DialogTitle id="send-statement-sms-title">Send statement SMS — {tenantName}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          {!canReachServer ? (
            <Alert severity="warning">An internet connection is required to queue SMS.</Alert>
          ) : null}
          {smsOptOut ? (
            <Alert severity="warning">This tenant is opted out of SMS. The backend may suppress the message for review.</Alert>
          ) : null}
          {error ? <Alert severity="error" role="alert">{error}</Alert> : null}
          {notice ? <Alert severity="success" role="status">{notice}</Alert> : null}
          <Alert severity="info">
            Queues the stored billing notification template with the tenant&apos;s statement revision. Delivery is not confirmed until the provider reports status.
          </Alert>
          <TextField
            label="Period (optional, YYYY-MM)"
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
            size="small"
            fullWidth
            placeholder="Latest statement"
            inputProps={{ 'aria-label': 'Statement period YYYY-MM' }}
          />
          <FormControlLabel
            control={<Checkbox checked={forceResend} onChange={(e) => setForceResend(e.target.checked)} />}
            label="Force resend for this statement revision"
          />
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose} variant="outlined">Close</Button>
        <Button
          variant="contained"
          disabled={send.isPending || !canReachServer}
          onClick={() => { setError(null); send.mutate(); }}
        >
          {send.isPending ? 'Queueing…' : 'Queue statement SMS'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function MoveTenantDialog({
  tenant,
  onClose,
  onMoved,
}: {
  tenant: TenantDetail;
  onClose: () => void;
  onMoved: () => void;
}) {
  const [houseId, setHouseId] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const connectivity = useConnectivity();
  const canReachServer = connectivity.state === 'online' || connectivity.state === 'syncing' || connectivity.state === 'sync-error';

  const { data: houses } = useQuery({
    queryKey: estateKeys.houses(tenant.estateId, { purpose: 'tenant-move', status: 'vacant' }),
    queryFn: () => housesApi.list({ estateId: tenant.estateId, status: 'vacant', limit: 100 }),
  });

  const vacantSameEstate = (houses?.items ?? []).filter((h) => h._id !== tenant.houseId);

  const mutation = useMutation({
    mutationFn: () => tenantsApi.move(tenant._id, houseId),
    onSuccess: onMoved,
    onError: (err) => setFormError(err instanceof ApiError ? err.message : 'Unable to move tenant.'),
  });

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs" aria-labelledby="move-tenant-title">
      <DialogTitle id="move-tenant-title">Move {tenant.name}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          {!canReachServer ? (
            <Alert severity="warning">An internet connection is required for this financial action.</Alert>
          ) : null}
          {formError ? <Alert severity="error" role="alert">{formError}</Alert> : null}
          <Typography variant="body2" color="text.secondary">
            Select a vacant house in the same estate. The backend validates ownership and vacates the old house atomically.
          </Typography>
          {vacantSameEstate.length === 0 ? (
            <Alert severity="info">No vacant houses in this estate.</Alert>
          ) : (
            <Select
              displayEmpty
              value={houseId}
              onChange={(e) => setHouseId(e.target.value)}
              fullWidth
              inputProps={{ 'aria-label': 'Vacant house' }}
            >
              <MenuItem value="" disabled>Select vacant house</MenuItem>
              {vacantSameEstate.map((h) => (
                <MenuItem key={h._id} value={h._id}>{h.houseNumber}</MenuItem>
              ))}
            </Select>
          )}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose} variant="outlined">Cancel</Button>
        <Button
          variant="contained"
          disabled={!houseId || mutation.isPending || !canReachServer}
          onClick={() => { setFormError(null); mutation.mutate(); }}
        >
          {!canReachServer ? 'Offline' : mutation.isPending ? 'Moving…' : 'Confirm move'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
