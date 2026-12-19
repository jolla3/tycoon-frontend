'use client';

import Link from 'next/link';
import { Alert, Box, Button, Card, Skeleton, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography } from '@mui/material';
import type { BankingOperationalReport } from '@/lib/api/reports';
import type { CapabilityStatus } from '@/features/capabilities/capability-state';
import { ApiError } from '@/lib/api/client';
import { formatCents, formatMaybeCents, formatMaybeNumber, UNAVAILABLE } from '@/lib/formatting/currency';
import { dateFormat } from '@/lib/dates/period';
import { countEntries } from '@/features/reports/reports-v2';
import { ReportBarChart } from '@/features/reports/report-charts';
import { ReportCard, ReportEmpty, ReportStat, ReportStatGrid, ExportAction } from '@/features/reports/report-ui';
import { downloadCsv } from '@/features/reports/export-csv';
import { bankingOperationsCsv } from '@/features/reports/exports';
import { bankingOperationsSheets, buildExportWorkbook, exportFileBase } from '@/features/reports/xlsx-exports';
import { downloadXlsx } from '@/lib/export/xlsx';

function keyLabel(key: string): string {
  return key ? key.replace(/_/g, ' ') : UNAVAILABLE;
}

function errText(error: unknown): string {
  return error instanceof ApiError ? error.message : 'The banking operational report could not be loaded.';
}

export function BankingTab({
  enabled,
  capabilitiesReady,
  capabilityStatus,
  data,
  loading,
  error,
  period,
  scopeLabel = 'Selected estate scope',
}: {
  enabled: boolean;
  capabilitiesReady: boolean;
  capabilityStatus: CapabilityStatus;
  data?: BankingOperationalReport;
  loading: boolean;
  error: unknown;
  period: string;
  scopeLabel?: string;
}) {
  if (!capabilitiesReady) {
    return (
      <Alert severity="info" role="status">
        {capabilityStatus === 'loading'
          ? 'Checking Banking product access… Banking figures stay hidden until entitlement is confirmed.'
          : 'Banking figures are hidden because product access could not be confirmed. Unknown access is never treated as enabled or as zero.'}
      </Alert>
    );
  }
  if (!enabled) {
    return (
      <Alert severity="info" role="status">
        Banking operations are not included in this account&apos;s subscription. No banking queries were sent and no figures are shown.
      </Alert>
    );
  }
  if (loading && !data) {
    return <Card sx={{ p: 2 }} aria-busy="true"><Skeleton height={220} /></Card>;
  }
  if (error && !data) {
    return <Alert severity="error" role="alert">{errText(error)} Figures are hidden rather than guessed.</Alert>;
  }
  if (!data) {
    return <Alert severity="warning" role="alert">Banking operational data is not available for {period}.</Alert>;
  }

  const totals = data.totals;
  const matchData = countEntries(data.byMatchStatus).map(([key, count]) => ({ name: keyLabel(key), Messages: count }));
  const processingData = countEntries(data.byProcessingState).map(([key, count]) => ({ name: keyLabel(key), Messages: count }));
  const eventData = countEntries(data.byEventType).map(([key, count]) => ({ name: keyLabel(key), Messages: count }));

  return (
    <Stack spacing={3}>
      <ReportCard
        title="Banking operations"
        description="Persisted bank transaction postings and their allocation status for the selected period and estate scope. Read-only: this report never mutates bank or ledger records."
        source={`Source: /reports/banking · period ${data.period ?? period} · visibility ${data.visibility} · window ${data.startDate ? dateFormat(data.startDate, 'DD MMM YYYY') : UNAVAILABLE} – ${data.endDate ? dateFormat(data.endDate, 'DD MMM YYYY') : UNAVAILABLE}.`}
        actions={
          <ExportAction
            label="Export estate totals (Excel)"
            disabled={!Array.isArray(data.byEstate)}
            onExport={() => {
              const meta = { period: data.period ?? period, scopeLabel };
              downloadXlsx(`${exportFileBase('banking-operations', meta)}.xlsx`, buildExportWorkbook(bankingOperationsSheets(data, meta), 'Banking operations'));
            }}
            onExportCsv={() => downloadCsv(`banking-operations-${data.period ?? period}.csv`, bankingOperationsCsv(data))}
          />
        }
      >
        <ReportStatGrid>
          <ReportStat label="Transactions" value={formatMaybeNumber(totals?.transactionCount)} />
          <ReportStat label="Credits" value={formatMaybeCents(totals?.totalCreditsCents)} tone="success" />
          <ReportStat label="Debits" value={formatMaybeCents(totals?.totalDebitsCents)} />
          <ReportStat
            label="Unmatched"
            value={`${formatMaybeNumber(totals?.unmatchedCount)} · ${formatMaybeCents(totals?.unmatchedCents)}`}
            tone={(totals?.unmatchedCount ?? 0) > 0 ? 'warning' : 'default'}
          />
          <ReportStat label="Bank accounts" value={formatMaybeNumber(totals?.accountCount)} />
          <ReportStat label="Connections" value={formatMaybeNumber(totals?.connectionCount)} />
        </ReportStatGrid>
      </ReportCard>

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: 'repeat(3, minmax(0, 1fr))' }, gap: 2 }}>
        <Card sx={{ p: 2, minWidth: 0 }}>
          <ReportBarChart
            title="Transactions by match status"
            hint="Selected period · transaction counts"
            data={matchData}
            series={[{ key: 'Messages', label: 'Transactions', color: '#006494' }]}
            unavailable={!data.byMatchStatus}
            unavailableMessage="Match status breakdown is not available."
            emptyMessage="No bank transactions in this period."
            ariaLabel="Bar chart of bank transactions by match status"
            height={200}
          />
        </Card>
        <Card sx={{ p: 2, minWidth: 0 }}>
          <ReportBarChart
            title="Transactions by processing state"
            hint="Selected period · transaction counts"
            data={processingData}
            series={[{ key: 'Messages', label: 'Transactions', color: '#006494' }]}
            unavailable={!data.byProcessingState}
            unavailableMessage="Processing state breakdown is not available."
            emptyMessage="No bank transactions in this period."
            ariaLabel="Bar chart of bank transactions by processing state"
            height={200}
          />
        </Card>
        <Card sx={{ p: 2, minWidth: 0 }}>
          <ReportBarChart
            title="Transactions by event type"
            hint="Selected period · transaction counts"
            data={eventData}
            series={[{ key: 'Messages', label: 'Transactions', color: '#006494' }]}
            unavailable={!data.byEventType}
            unavailableMessage="Event type breakdown is not available."
            emptyMessage="No bank transactions in this period."
            ariaLabel="Bar chart of bank transactions by event type"
            height={200}
          />
        </Card>
      </Box>

      <Card sx={{ p: 2, minWidth: 0 }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'flex-start' }} spacing={1} sx={{ mb: 1.5 }}>
          <Box>
            <Typography variant="subtitle1" component="h3">Banking by estate</Typography>
            <Typography variant="caption" color="text.secondary" component="div">
              Source: /reports/banking byEstate · credits, debits and unmatched counts.
            </Typography>
          </Box>
          <Button component={Link} href="/transactions" size="small" variant="outlined">Open transactions</Button>
        </Stack>
        {!Array.isArray(data.byEstate) ? (
          <ReportEmpty title="Estate banking breakdown unavailable" description="The report response did not include byEstate." />
        ) : data.byEstate.length === 0 ? (
          <ReportEmpty title="No estate banking activity" description="No bank transactions were recorded for this period and scope." />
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
                    <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{formatMaybeNumber(row.unmatchedCount)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </Card>

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: 'repeat(2, minmax(0, 1fr))' }, gap: 2 }}>
        <Card sx={{ p: 2, minWidth: 0 }}>
          <Typography variant="subtitle1" component="h3" sx={{ mb: 1 }}>Bank accounts</Typography>
          {!Array.isArray(data.accounts) ? (
            <ReportEmpty title="Account list unavailable" description="The report response did not include bank accounts." />
          ) : data.accounts.length === 0 ? (
            <ReportEmpty title="No bank accounts recorded" />
          ) : (
            <TableContainer>
              <Table size="small" aria-label="Bank accounts">
                <TableHead>
                  <TableRow>
                    <TableCell>Account</TableCell>
                    <TableCell>Estate</TableCell>
                    <TableCell>Connection</TableCell>
                    <TableCell>Validation</TableCell>
                    <TableCell>Last synced</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {data.accounts.map((account) => (
                    <TableRow key={account.id}>
                      <TableCell>
                        <Typography variant="body2" fontWeight={600}>{account.accountName}</Typography>
                        <Typography variant="caption" color="text.secondary">{account.provider} · {account.currency}</Typography>
                      </TableCell>
                      <TableCell>{account.estateId}</TableCell>
                      <TableCell>{account.connectionStatus}</TableCell>
                      <TableCell>{account.validationStatus}</TableCell>
                      <TableCell sx={{ whiteSpace: 'nowrap' }}>
                        {account.lastSyncedAt ? dateFormat(account.lastSyncedAt, 'DD MMM YYYY HH:mm') : UNAVAILABLE}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </Card>

        <Card sx={{ p: 2, minWidth: 0 }}>
          <Typography variant="subtitle1" component="h3" sx={{ mb: 1 }}>Bank connections</Typography>
          {!Array.isArray(data.connections) ? (
            <ReportEmpty title="Connection list unavailable" description="The report response did not include bank connections." />
          ) : data.connections.length === 0 ? (
            <ReportEmpty title="No bank connections recorded" />
          ) : (
            <TableContainer>
              <Table size="small" aria-label="Bank connections">
                <TableHead>
                  <TableRow>
                    <TableCell>Connection</TableCell>
                    <TableCell>Estate</TableCell>
                    <TableCell>Status</TableCell>
                    <TableCell>Last auth</TableCell>
                    <TableCell>Last sync</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {data.connections.map((connection) => (
                    <TableRow key={connection.id}>
                      <TableCell>
                        <Typography variant="body2" fontWeight={600}>{connection.displayName || connection.provider}</Typography>
                        <Typography variant="caption" color="text.secondary">{connection.provider}</Typography>
                      </TableCell>
                      <TableCell>{connection.estateId || '—'}</TableCell>
                      <TableCell>{connection.status}</TableCell>
                      <TableCell sx={{ whiteSpace: 'nowrap' }}>
                        {connection.lastAuthAt ? dateFormat(connection.lastAuthAt, 'DD MMM YYYY HH:mm') : UNAVAILABLE}
                      </TableCell>
                      <TableCell sx={{ whiteSpace: 'nowrap' }}>
                        {connection.lastSyncAt ? dateFormat(connection.lastSyncAt, 'DD MMM YYYY HH:mm') : UNAVAILABLE}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </Card>
      </Box>

      <Typography variant="caption" color="text.secondary" component="p">
        All amounts are shown exactly as returned by the backend (integer cents formatted for display). Totals reconcile to byEstate where both are supplied; missing fields render as {UNAVAILABLE.toLowerCase()}.
      </Typography>
    </Stack>
  );
}
