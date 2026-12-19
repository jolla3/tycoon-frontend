'use client';

// Read-only operational dashboards over the canonical product-gated reports.
// Unknown or missing figures render as "Not available" and are never coerced to
// zero. M-PESA receipt states are displayed only when they reconcile to the
// provider-observed total. These components never mutate provider records.

import { useQuery } from '@tanstack/react-query';
import {
  Alert,
  Box,
  Card,
  Divider,
  Skeleton,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import { PeriodSelector } from '@/components/ui/period-selector';
import { usePeriod } from '@/features/dashboard/period-context';
import { useCapabilities } from '@/features/capabilities/capability-context';
import { reportsApi, type BankingOperationalReport, type MpesaOperationalReport } from '@/lib/api/reports';
import { ApiError } from '@/lib/api/client';
import { dateFormat } from '@/lib/dates/period';
import { formatCents, formatMaybeCents, formatMaybeNumber, UNAVAILABLE } from '@/lib/formatting/currency';
import { countEntries } from '@/features/reports/reports-v2';
import { summaryReconciles, summaryRows } from '@/features/mpesa/summary-view';
import { useSession } from '@/features/auth/session-context';
import { identityKeyFromUser } from '@/lib/session/local-session-marker';

const MATCH_STATUS_LABEL: Record<string, string> = {
  MATCHED: 'Matched',
  UNMATCHED: 'Unmatched',
  PARTIAL: 'Partial',
  MANUAL_REVIEW: 'Manual review',
};

function keyLabel(key: string): string {
  return key ? key.replace(/_/g, ' ') : UNAVAILABLE;
}

function errorText(err: unknown, fallback: string): string {
  return err instanceof ApiError ? err.message : fallback;
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <Box
      sx={{
        px: 1.5,
        py: 1.25,
        border: '1px solid',
        borderColor: 'divider',
        borderRadius: 2,
        bgcolor: '#F8FAFC',
        minWidth: 0,
      }}
    >
      <Typography variant="caption" color="text.secondary" component="div" sx={{ lineHeight: 1.35 }}>{label}</Typography>
      <Typography fontWeight={600} sx={{ fontVariantNumeric: 'tabular-nums', mt: 0.25 }}>{value}</Typography>
    </Box>
  );
}

const STAT_GRID_SX = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(132px, 1fr))',
  gap: 1.5,
} as const;

function PeriodHeader({ title, source }: { title: string; source: string }) {
  return (
    <Stack
      direction={{ xs: 'column', sm: 'row' }}
      justifyContent="space-between"
      alignItems={{ sm: 'flex-start' }}
      spacing={1.5}
    >
      <Box>
        <Typography variant="subtitle1" component="h3" fontWeight={600}>{title}</Typography>
        <Typography variant="caption" color="text.secondary">{source}</Typography>
      </Box>
      <PeriodSelector />
    </Stack>
  );
}

export function BankingOperationsCard() {
  const { period } = usePeriod();
  const { user } = useSession();
  const identity = user ? identityKeyFromUser(user) : 'anon';
  const { canUseProduct } = useCapabilities();
  const enabled = canUseProduct('BANKING');

  const query = useQuery({
    queryKey: ['reports', 'banking', identity, period.period],
    queryFn: () => reportsApi.banking(period.period),
    enabled,
    retry: false,
  });
  const data: BankingOperationalReport | undefined = query.data;

  return (
    <Card sx={{ p: 2, mb: 3 }}>
      <Stack spacing={1.5}>
        <PeriodHeader
          title="Banking operations"
          source={`Period ${period.period} · source /reports/banking · persisted bank transactions and connection records only`}
        />
        {!enabled ? (
          <Alert severity="info">Banking operations are hidden because this account is not entitled to Banking.</Alert>
        ) : query.isLoading ? (
          <Box aria-busy="true"><Skeleton height={120} /></Box>
        ) : query.isError ? (
          <Alert severity="warning" role="alert">
            {errorText(query.error, 'Banking operational report could not be loaded.')} Figures are hidden rather than guessed.
          </Alert>
        ) : data ? (
          <>
            <Typography variant="caption" color="text.secondary">
              {data.startDate && data.endDate
                ? `${dateFormat(data.startDate, 'DD MMM YYYY')} – ${dateFormat(data.endDate, 'DD MMM YYYY')} · visibility ${data.visibility ?? UNAVAILABLE}`
                : `visibility ${data.visibility ?? UNAVAILABLE}`}
            </Typography>
            <Box sx={STAT_GRID_SX}>
              <Stat label="Transactions" value={formatMaybeNumber(data.totals?.transactionCount)} />
              <Stat label="Credits" value={formatMaybeCents(data.totals?.totalCreditsCents)} />
              <Stat label="Debits" value={formatMaybeCents(data.totals?.totalDebitsCents)} />
              <Stat
                label="Unmatched"
                value={
                  data.totals && typeof data.totals.unmatchedCount === 'number'
                    ? `${data.totals.unmatchedCount} · ${formatMaybeCents(data.totals.unmatchedCents)}`
                    : UNAVAILABLE
                }
              />
              <Stat label="Accounts" value={formatMaybeNumber(data.totals?.accountCount)} />
              <Stat label="Connections" value={formatMaybeNumber(data.totals?.connectionCount)} />
            </Box>

            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: { xs: '1fr', md: 'repeat(3, minmax(0, 1fr))' },
                gap: 2,
              }}
            >
              <Box>
                <Typography variant="subtitle2" component="h4" gutterBottom>By match status</Typography>
                {countEntries(data.byMatchStatus).length === 0 ? (
                  <Typography variant="body2" color="text.secondary">No data returned.</Typography>
                ) : countEntries(data.byMatchStatus).map(([key, count]) => (
                  <Stack key={key} direction="row" justifyContent="space-between" spacing={1}>
                    <Typography variant="body2" color="text.secondary">{MATCH_STATUS_LABEL[key] ?? keyLabel(key)}</Typography>
                    <Typography variant="body2" fontWeight={600} sx={{ fontVariantNumeric: 'tabular-nums' }}>{count}</Typography>
                  </Stack>
                ))}
              </Box>
              <Box>
                <Typography variant="subtitle2" component="h4" gutterBottom>By processing state</Typography>
                {countEntries(data.byProcessingState).length === 0 ? (
                  <Typography variant="body2" color="text.secondary">No data returned.</Typography>
                ) : countEntries(data.byProcessingState).map(([key, count]) => (
                  <Stack key={key} direction="row" justifyContent="space-between" spacing={1}>
                    <Typography variant="body2" color="text.secondary">{keyLabel(key)}</Typography>
                    <Typography variant="body2" fontWeight={600} sx={{ fontVariantNumeric: 'tabular-nums' }}>{count}</Typography>
                  </Stack>
                ))}
              </Box>
              <Box>
                <Typography variant="subtitle2" component="h4" gutterBottom>By event type</Typography>
                {countEntries(data.byEventType).length === 0 ? (
                  <Typography variant="body2" color="text.secondary">No data returned.</Typography>
                ) : countEntries(data.byEventType).map(([key, count]) => (
                  <Stack key={key} direction="row" justifyContent="space-between" spacing={1}>
                    <Typography variant="body2" color="text.secondary">{keyLabel(key)}</Typography>
                    <Typography variant="body2" fontWeight={600} sx={{ fontVariantNumeric: 'tabular-nums' }}>{count}</Typography>
                  </Stack>
                ))}
              </Box>
            </Box>

            <Divider />

            <Box>
              <Typography variant="subtitle2" component="h4" gutterBottom>By estate</Typography>
              {(data.byEstate ?? []).length === 0 ? (
                <Typography variant="body2" color="text.secondary">No estate banking activity for this period.</Typography>
              ) : (
                <TableContainer>
                  <Table size="small" aria-label="Banking operations by estate">
                    <TableHead>
                      <TableRow>
                        <TableCell>Estate</TableCell>
                        <TableCell align="right">Transactions</TableCell>
                        <TableCell align="right">Credits</TableCell>
                        <TableCell align="right">Debits</TableCell>
                        <TableCell align="right">Unmatched</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {data.byEstate.map((row) => (
                        <TableRow key={row.estateId}>
                          <TableCell>{row.estateId}</TableCell>
                          <TableCell align="right">{formatMaybeNumber(row.transactionCount)}</TableCell>
                          <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{formatMaybeCents(row.creditsCents)}</TableCell>
                          <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{formatMaybeCents(row.debitsCents)}</TableCell>
                          <TableCell align="right">{formatMaybeNumber(row.unmatchedCount)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>
              )}
            </Box>

            <Box>
              <Typography variant="subtitle2" component="h4" gutterBottom>Accounts and connections</Typography>
              {(data.accounts ?? []).length === 0 && (data.connections ?? []).length === 0 ? (
                <Typography variant="body2" color="text.secondary">No bank accounts or connections recorded.</Typography>
              ) : (
                <Stack spacing={1} divider={<Divider />}>
                  {(data.accounts ?? []).map((a) => (
                    <Box key={a.id}>
                      <Typography variant="body2" fontWeight={600}>{a.accountName} · {a.provider} · {a.currency}</Typography>
                      <Typography variant="caption" color="text.secondary">
                        Estate {a.estateId} · connection {a.connectionStatus ?? UNAVAILABLE} · validation {a.validationStatus ?? UNAVAILABLE} · last synced {a.lastSyncedAt ? dateFormat(a.lastSyncedAt, 'DD MMM YYYY HH:mm') : UNAVAILABLE}
                      </Typography>
                    </Box>
                  ))}
                  {(data.connections ?? []).map((c) => (
                    <Box key={c.id}>
                      <Typography variant="body2" fontWeight={600}>{c.displayName || c.provider} · {c.provider}</Typography>
                      <Typography variant="caption" color="text.secondary">
                        Estate {c.estateId ?? '—'} · status {c.status ?? UNAVAILABLE} · last auth {c.lastAuthAt ? dateFormat(c.lastAuthAt, 'DD MMM YYYY HH:mm') : UNAVAILABLE} · last sync {c.lastSyncAt ? dateFormat(c.lastSyncAt, 'DD MMM YYYY HH:mm') : UNAVAILABLE}
                      </Typography>
                    </Box>
                  ))}
                </Stack>
              )}
            </Box>
          </>
        ) : null}
      </Stack>
    </Card>
  );
}

export function MpesaOperationsCard() {
  const { period } = usePeriod();
  const { user } = useSession();
  const identity = user ? identityKeyFromUser(user) : 'anon';
  const { canUseProduct } = useCapabilities();
  const enabled = canUseProduct('MPESA');

  const query = useQuery({
    queryKey: ['reports', 'mpesa', identity, period.period],
    queryFn: () => reportsApi.mpesa(period.period),
    enabled,
    retry: false,
  });
  const data: MpesaOperationalReport | undefined = query.data;
  const reconciles = data ? summaryReconciles(data) : false;

  return (
    <Card sx={{ p: 2, mb: 2 }}>
      <Stack spacing={1.5}>
        <PeriodHeader
          title="M-PESA operations"
          source={`Period ${period.period} · source /reports/mpesa · provider-observed receipts, each in exactly one state`}
        />
        {!enabled ? (
          <Alert severity="info">M-PESA operations are hidden because this account is not entitled to M-PESA.</Alert>
        ) : query.isLoading ? (
          <Box aria-busy="true"><Skeleton height={120} /></Box>
        ) : query.isError ? (
          <Alert severity="warning" role="alert">
            {errorText(query.error, 'M-PESA operational report could not be loaded.')} Figures are hidden rather than guessed.
          </Alert>
        ) : data ? (
          !reconciles ? (
            <Alert severity="error" role="alert">
              The M-PESA summary did not reconcile to the provider-observed total, so its figures are hidden. Please report this.
            </Alert>
          ) : (
            <>
              <Typography variant="caption" color="text.secondary">
                {data.startDate && data.endDate
                  ? `${dateFormat(data.startDate, 'DD MMM YYYY')} – ${dateFormat(data.endDate, 'DD MMM YYYY')}`
                  : undefined}
                {data.scope === 'ESTATE_RESTRICTED' ? ' · showing only receipts tied to your estates' : ''}
              </Typography>
              <Box sx={STAT_GRID_SX}>
                <Stat
                  label="Received from M-PESA"
                  value={
                    data.providerObserved
                      ? `${formatCents(data.providerObserved.amountCents)} · ${data.providerObserved.count} receipt(s)`
                      : UNAVAILABLE
                  }
                />
                <Stat label="Posted receipts" value={formatMaybeNumber(data.posted?.receiptCount)} />
                <Stat label="Rent payments created" value={formatMaybeNumber(data.posted?.paymentCount)} />
                <Stat label="Posted amount" value={formatMaybeCents(data.posted?.amountCents)} />
                <Stat label="Credit earned" value={formatMaybeCents(data.posted?.creditEarnedCents)} />
                <Stat label="Pending review" value={formatMaybeNumber(data.operational?.pendingReviewCount)} />
              </Box>

              <TableContainer>
                <Table size="small" aria-label="M-PESA receipt states">
                  <TableHead>
                    <TableRow>
                      <TableCell>State</TableCell>
                      <TableCell>Meaning</TableCell>
                      <TableCell align="right">Count</TableCell>
                      <TableCell align="right">Amount</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {summaryRows(data).map((row) => (
                      <TableRow key={row.key}>
                        <TableCell>{row.label}</TableCell>
                        <TableCell><Typography variant="caption" color="text.secondary">{row.help}</Typography></TableCell>
                        <TableCell align="right">{formatMaybeNumber(row.count)}</TableCell>
                        <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{formatMaybeCents(row.amountCents)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>

              <Box>
                <Typography variant="subtitle2" component="h4" gutterBottom>Verification breakdown</Typography>
                <Stack direction="row" spacing={2} flexWrap="wrap" useFlexGap>
                  {Object.entries(data.verification ?? {}).map(([state, bucket]) => (
                    <Box key={state}>
                      <Typography variant="caption" color="text.secondary">{keyLabel(state)}</Typography>
                      <Typography variant="body2" fontWeight={600} sx={{ fontVariantNumeric: 'tabular-nums' }}>
                        {formatMaybeCents(bucket?.amountCents)} · {formatMaybeNumber(bucket?.count)}
                      </Typography>
                    </Box>
                  ))}
                </Stack>
              </Box>
            </>
          )
        ) : null}
      </Stack>
    </Card>
  );
}
