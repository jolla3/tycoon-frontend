'use client';

import Link from 'next/link';
import { Alert, Box, Button, Card, Skeleton, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography } from '@mui/material';
import type { MpesaOperationalReport } from '@/lib/api/reports';
import type { CapabilityStatus } from '@/features/capabilities/capability-state';
import { ApiError } from '@/lib/api/client';
import { formatCents, formatMaybeCents, formatMaybeNumber, UNAVAILABLE } from '@/lib/formatting/currency';
import { dateFormat } from '@/lib/dates/period';
import { summaryReconciles, summaryRows } from '@/features/mpesa/summary-view';
import { ReportCard, ReportEmpty, ReportStat, ReportStatGrid, ExportAction } from '@/features/reports/report-ui';
import { downloadCsv } from '@/features/reports/export-csv';
import { mpesaOperationsCsv } from '@/features/reports/exports';
import { buildExportWorkbook, exportFileBase, mpesaOperationsSheets } from '@/features/reports/xlsx-exports';
import { downloadXlsx } from '@/lib/export/xlsx';

function keyLabel(key: string): string {
  return key ? key.replace(/_/g, ' ') : UNAVAILABLE;
}

function errText(error: unknown): string {
  return error instanceof ApiError ? error.message : 'The M-PESA operational report could not be loaded.';
}

export function MpesaTab({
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
  data?: MpesaOperationalReport;
  loading: boolean;
  error: unknown;
  period: string;
  scopeLabel?: string;
}) {
  if (!capabilitiesReady) {
    return (
      <Alert severity="info" role="status">
        {capabilityStatus === 'loading'
          ? 'Checking M-PESA product access… M-PESA figures stay hidden until entitlement is confirmed.'
          : 'M-PESA figures are hidden because product access could not be confirmed. Unknown access is never treated as enabled or as zero.'}
      </Alert>
    );
  }
  if (!enabled) {
    return (
      <Alert severity="info" role="status">
        M-PESA operations are not included in this account&apos;s subscription. No M-PESA queries were sent and no figures are shown.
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
    return <Alert severity="warning" role="alert">M-PESA operational data is not available for {period}.</Alert>;
  }

  const reconciles = summaryReconciles(data);
  const rows = summaryRows(data);
  const verificationEntries = Object.entries(data.verification ?? {});
  const operational = data.operational;

  return (
    <Stack spacing={3}>
      <ReportCard
        title="M-PESA operations"
        description="Every receipt is counted in exactly one state bucket. Verification is a second breakdown of the same receipts, not extra money. Nothing here mutates provider records."
        source={`Source: /reports/mpesa · period ${data.period ?? period} · window ${data.startDate ? dateFormat(data.startDate, 'DD MMM YYYY') : UNAVAILABLE} – ${data.endDate ? dateFormat(data.endDate, 'DD MMM YYYY') : UNAVAILABLE}${data.scope === 'ESTATE_RESTRICTED' ? ' · limited to receipts tied to your estates' : ''}.`}
        actions={
          <ExportAction
            label="Export state buckets (Excel)"
            disabled={!reconciles}
            onExport={() => {
              const meta = { period: data.period ?? period, scopeLabel };
              downloadXlsx(`${exportFileBase('mpesa-operations', meta)}.xlsx`, buildExportWorkbook(mpesaOperationsSheets(data, meta), 'M-PESA operations'));
            }}
            onExportCsv={() => downloadCsv(`mpesa-operations-${data.period ?? period}.csv`, mpesaOperationsCsv(data))}
          />
        }
      >
        {!reconciles ? (
          <Alert severity="error" role="alert">
            The M-PESA summary did not reconcile to the provider-observed total, so its figures are hidden. Please report this discrepancy.
          </Alert>
        ) : (
          <ReportStatGrid>
            <ReportStat
              label="Received from M-PESA"
              value={`${formatMaybeCents(data.providerObserved?.amountCents)} · ${formatMaybeNumber(data.providerObserved?.count)} receipts`}
            />
            <ReportStat label="Posted receipts" value={formatMaybeNumber(data.posted?.receiptCount)} tone="success" />
            <ReportStat label="Rent payments created" value={formatMaybeNumber(data.posted?.paymentCount)} />
            <ReportStat label="Posted amount" value={formatMaybeCents(data.posted?.amountCents)} tone="success" />
            <ReportStat label="Credit earned" value={formatMaybeCents(data.posted?.creditEarnedCents)} />
            <ReportStat
              label="Pending review"
              value={formatMaybeNumber(operational?.pendingReviewCount)}
              tone={(operational?.pendingReviewCount ?? 0) > 0 ? 'warning' : 'default'}
            />
          </ReportStatGrid>
        )}
      </ReportCard>

      {reconciles ? (
        <>
          <Card sx={{ p: 2, minWidth: 0 }}>
            <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'flex-start' }} spacing={1} sx={{ mb: 1.5 }}>
              <Box>
                <Typography variant="subtitle1" component="h3">Receipt states</Typography>
                <Typography variant="caption" color="text.secondary" component="div">
                  State counts reconcile to the provider-observed total above.
                </Typography>
              </Box>
              <Button component={Link} href="/payments/mpesa-submissions" size="small" variant="outlined">Open M-PESA review queue</Button>
            </Stack>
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
                  {rows.map((row) => (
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
          </Card>

          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: 'minmax(0, 0.85fr) minmax(0, 1.15fr)' }, gap: 2 }}>
            <Card sx={{ p: 2, minWidth: 0 }}>
              <Typography variant="subtitle1" component="h3" sx={{ mb: 1 }}>Verification breakdown</Typography>
              <Typography variant="caption" color="text.secondary" component="p" sx={{ mb: 1.5 }}>
                Second breakdown of the same receipts, not additional money.
              </Typography>
              {verificationEntries.length === 0 ? (
                <ReportEmpty title="No verification breakdown returned" />
              ) : (
                <ReportStatGrid>
                  {verificationEntries.map(([state, bucket]) => (
                    <ReportStat
                      key={state}
                      label={keyLabel(state)}
                      value={`${formatCents(bucket.amountCents)} · ${bucket.count}`}
                    />
                  ))}
                </ReportStatGrid>
              )}
            </Card>

            <Card sx={{ p: 2, minWidth: 0 }}>
              <Typography variant="subtitle1" component="h3" sx={{ mb: 1 }}>Receipts by estate</Typography>
              {!Array.isArray(data.byEstate) ? (
                <ReportEmpty title="Estate breakdown unavailable" description="The report response did not include byEstate." />
              ) : data.byEstate.length === 0 ? (
                <ReportEmpty title="No M-PESA receipts by estate" description="No estate-attributed M-PESA receipts were returned for this period." />
              ) : (
                <TableContainer>
                  <Table size="small" aria-label="M-PESA receipts by estate">
                    <TableHead>
                      <TableRow>
                        <TableCell>Estate</TableCell>
                        <TableCell align="right">Observed amount</TableCell>
                        <TableCell align="right">Receipts</TableCell>
                        <TableCell align="right">Posted</TableCell>
                        <TableCell align="right">Unallocated</TableCell>
                        <TableCell align="right">Held for review</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {data.byEstate.map((row, index) => (
                        <TableRow key={row.estateId ? String(row.estateId) : `unattributed-${index}`}>
                          <TableCell>{row.estateId || 'Unattributed'}</TableCell>
                          <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{formatMaybeCents(row.providerObserved?.amountCents)}</TableCell>
                          <TableCell align="right">{formatMaybeNumber(row.providerObserved?.count)}</TableCell>
                          <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{formatMaybeCents(row.states?.POSTED?.amountCents)}</TableCell>
                          <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                            {formatMaybeCents(row.states?.UNALLOCATED?.amountCents)}
                          </TableCell>
                          <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                            {formatMaybeCents(row.states?.QUARANTINED?.amountCents)}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>
              )}
            </Card>
          </Box>
        </>
      ) : null}
    </Stack>
  );
}
