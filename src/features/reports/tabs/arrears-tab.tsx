'use client';

import Link from 'next/link';
import { Alert, Box, Button, Card, Chip, Skeleton, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography } from '@mui/material';
import type { ManagementReport } from '@/lib/api/reports';
import { KpiCard } from '@/components/data-display/kpi-card';
import { formatMaybeCents, formatMaybeNumber } from '@/lib/formatting/currency';
import { describeAmountComparison } from '@/lib/formatting/comparison';
import { ApiError } from '@/lib/api/client';
import { ReportCard, ReportEmpty, ReportStat, ReportStatGrid, ExportAction } from '@/features/reports/report-ui';
import { downloadCsv } from '@/features/reports/export-csv';
import { arrearsCsv } from '@/features/reports/exports';
import { arrearsSheets, buildExportWorkbook, exportFileBase } from '@/features/reports/xlsx-exports';
import { downloadXlsx } from '@/lib/export/xlsx';

export function ArrearsTab({
  data,
  loading,
  error,
  scopeLabel = 'Selected estate scope',
}: {
  data?: ManagementReport;
  loading: boolean;
  error: unknown;
  scopeLabel?: string;
}) {
  if (loading && !data) {
    return <Card sx={{ p: 2 }}><Skeleton height={200} /></Card>;
  }
  if (error && !data) {
    const text = error instanceof ApiError ? error.message : 'The arrears report could not be loaded.';
    return <Alert severity="error" role="alert">{text} Figures are hidden rather than guessed.</Alert>;
  }
  if (!data) {
    return <Alert severity="warning">Arrears data is not available for this period and scope.</Alert>;
  }

  const rent = data.rent;
  const rows = data.arrears ?? [];
  const openChargeCount = rent?.openChargeCount;
  const comparison = describeAmountComparison(data.comparisons?.totalArrearsCents);

  return (
    <Stack spacing={3}>
      <ReportCard
        title="Rent & arrears"
        description="Open charge balances from RentCharge records across all periods in the selected estate scope. Charge-level figures, not ledger-authoritative tenant arrears and not net of tenant credit."
        source={`Source: /reports/management arrears and dashboard rent fields (${data.period ?? '—'}). Open a tenant workspace to see a tenant's own ledger-backed position.`}
        actions={
          <ExportAction
            label="Export open charges (Excel)"
            disabled={data.arrears === undefined}
            onExport={() => {
              if (data.arrears === undefined) return;
              const meta = { period: data.period ?? 'period', scopeLabel };
              downloadXlsx(`${exportFileBase('arrears', meta)}.xlsx`, buildExportWorkbook(arrearsSheets(rows, meta), 'Open charge balances'));
            }}
            onExportCsv={() => downloadCsv(`arrears-${data.period ?? 'period'}.csv`, arrearsCsv(rows))}
          />
        }
      >
        <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 2 }}>
          <KpiCard
            label="Total open arrears"
            value={formatMaybeCents(rent?.totalOpenBalanceCents)}
            note="All UNPAID/PARTIAL charges, all periods"
            accent="error"
            comparison={comparison}
          />
          <KpiCard
            label="Overdue open balance"
            value={formatMaybeCents(rent?.overdueOpenBalanceCents)}
            note="Open balances past due date (Nairobi)"
            accent="warning"
          />
          <KpiCard
            label="Open charges"
            value={formatMaybeNumber(openChargeCount)}
            note={`${formatMaybeNumber(rent?.overdueChargeCount)} overdue charge(s)`}
            accent="neutral"
          />
          <KpiCard
            label="Tenants with open balances"
            value={formatMaybeNumber(data.tenantsWithOutstandingCount)}
            note="Distinct tenant IDs on positive open charges"
            accent="warning"
          />
          <KpiCard
            label="Open charges — selected period"
            value={formatMaybeCents(rent?.openPeriodBalanceCents ?? rent?.outstandingCents)}
            note="Positive balances on this month's charges only"
          />
        </Box>

        <Box sx={{ mt: 2 }}>
          <ReportStatGrid>
            <ReportStat label="Rows returned" value={formatMaybeNumber(data.arrears?.length)} />
            <ReportStat label="Open charge count" value={formatMaybeNumber(openChargeCount)} />
            <ReportStat label="Overdue charge count" value={formatMaybeNumber(rent?.overdueChargeCount)} tone={(rent?.overdueChargeCount ?? 0) > 0 ? 'warning' : 'default'} />
            <ReportStat label="Report period" value={data.period ?? '—'} />
          </ReportStatGrid>
          <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 1 }}>
            {comparison && !comparison.available
              ? `Comparison unavailable: ${comparison.reason}`
              : 'Total open arrears is a current snapshot across all periods; the backend does not store historical portfolio arrears snapshots.'}
          </Typography>
        </Box>
      </ReportCard>

      <Card sx={{ p: 2, minWidth: 0 }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'flex-end' }} spacing={1} sx={{ mb: 1.5 }}>
          <Box>
            <Typography variant="subtitle1" component="h2">Open charge balances ({rows.length} rows)</Typography>
            <Typography variant="caption" color="text.secondary" component="div">
              Source: /reports/management arrears · charge-level records, may include charges from earlier tenancies.
            </Typography>
          </Box>
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
            <Button component={Link} href="/payments" size="small" variant="outlined">Record payment in Money In</Button>
            <Button component={Link} href="/tenants" size="small" variant="outlined">Tenants</Button>
          </Stack>
        </Stack>

        {data.arrears === undefined ? (
          <ReportEmpty title="Arrears rows unavailable" description="The report response did not include the arrears list. This is not confirmation that no charges are open." />
        ) : rows.length === 0 ? (
          <ReportEmpty title="No open charge balances returned" description="No UNPAID or PARTIAL charges with a positive balance were found for this estate scope." />
        ) : (
          <>
            <TableContainer>
              <Table size="small" aria-label="Open charge balances">
                <TableHead>
                  <TableRow>
                    <TableCell>Tenant</TableCell>
                    <TableCell>House</TableCell>
                    <TableCell>Period</TableCell>
                    <TableCell>Type</TableCell>
                    <TableCell align="right">Due</TableCell>
                    <TableCell align="right">Paid</TableCell>
                    <TableCell align="right">Balance</TableCell>
                    <TableCell>Status</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {rows.slice(0, 100).map((row, index) => (
                    <TableRow key={`${row.houseId ?? 'house'}-${row.period ?? 'period'}-${row.chargeType ?? 'type'}-${index}`}>
                      <TableCell>{row.tenant || '—'}</TableCell>
                      <TableCell>{row.house || '—'}</TableCell>
                      <TableCell>{row.period || '—'}</TableCell>
                      <TableCell>{row.chargeType || 'RENT'}</TableCell>
                      <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{formatMaybeCents(row.dueCents)}</TableCell>
                      <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{formatMaybeCents(row.paidCents)}</TableCell>
                      <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{formatMaybeCents(row.balanceCents)}</TableCell>
                      <TableCell><Chip size="small" label={row.status} variant="outlined" /></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
            {rows.length > 100 ? (
              <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 1 }}>
                Showing the first 100 of {rows.length} rows. Export the CSV for the full list.
              </Typography>
            ) : null}
          </>
        )}
      </Card>
    </Stack>
  );
}
