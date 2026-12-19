'use client';

import Link from 'next/link';
import {
  Alert,
  Box,
  Button,
  Card,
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
import { Banknote, Percent, TrendingUp, Wallet } from 'lucide-react';
import type { ManagementReport, PaymentReportRow } from '@/lib/api/reports';
import { KpiCard } from '@/components/data-display/kpi-card';
import { formatCents, formatMaybeCents, formatMaybeNumber, UNAVAILABLE } from '@/lib/formatting/currency';
import { describeAmountComparison, describeRateComparison } from '@/lib/formatting/comparison';
import { ApiError } from '@/lib/api/client';
import { dateFormat } from '@/lib/dates/period';
import { ReportBarChart } from '@/features/reports/report-charts';
import { ReportCard, ReportEmpty, ReportStat, ReportStatGrid, ExportAction } from '@/features/reports/report-ui';
import { downloadCsv } from '@/features/reports/export-csv';
import { paymentsCsv, recentPaymentsCsv } from '@/features/reports/exports';
import { buildExportWorkbook, exportFileBase, paymentsSheets, recentPaymentsSheets } from '@/features/reports/xlsx-exports';
import { downloadXlsx } from '@/lib/export/xlsx';

function message(err: unknown, fallback: string): string {
  return err instanceof ApiError ? err.message : fallback;
}

export function FinancialTab({
  data,
  loading,
  error,
  payments,
  paymentsLoading,
  paymentsError,
  scopeLabel = 'Selected estate scope',
}: {
  data?: ManagementReport;
  loading: boolean;
  error: unknown;
  payments?: PaymentReportRow[];
  paymentsLoading: boolean;
  paymentsError: unknown;
  scopeLabel?: string;
}) {
  if (loading && !data) {
    return <Card sx={{ p: 2 }}><Skeleton height={200} /></Card>;
  }
  if (error && !data) {
    return <Alert severity="error" role="alert">{message(error, 'The financial report could not be loaded.')} Figures are hidden rather than guessed.</Alert>;
  }
  if (!data) {
    return <Alert severity="warning">Financial report data is not available for this period and scope.</Alert>;
  }

  const rent = data.rent;
  const bvp = data.billedVsPaid;
  const total = bvp?.total;
  const billed = total?.billedCents ?? bvp?.billedCents;
  const paid = total?.paidCents ?? bvp?.paidCents;
  const outstanding = total?.balanceCents ?? bvp?.outstandingCents;
  const adjustments = total?.adjustmentsCents ?? bvp?.adjustmentsCents;
  const byChargeType = bvp?.byChargeType;
  const typeEntries = byChargeType ? Object.entries(byChargeType) : null;

  const chargeTypeData = (typeEntries ?? []).map(([type, slice]) => ({
    name: type.replace(/_/g, ' '),
    Billed: Math.round(slice.billedCents / 100),
    Paid: Math.round(slice.paidCents / 100),
  }));

  const trendPoints = Array.isArray(data.trend)
    ? data.trend.filter((p) => typeof p.billedCents === 'number' && typeof p.collectedCents === 'number')
    : null;
  const trendData = (trendPoints ?? []).map((p) => ({
    period: p.period,
    Billed: Math.round(p.billedCents / 100),
    Collected: Math.round(p.collectedCents / 100),
  }));

  const openPeriodCents =
    typeof rent?.openPeriodBalanceCents === 'number' ? rent.openPeriodBalanceCents : rent?.outstandingCents;
  const collectionRate = typeof rent?.collectionRatePercent === 'number' ? `${rent.collectionRatePercent}%` : UNAVAILABLE;

  const paymentRows = payments ?? null;

  return (
    <Stack spacing={3}>
      <ReportCard
        title="Financial performance"
        description="Billed, collected and outstanding figures are net charge amounts for the selected calendar month, compared with the immediately preceding month where the backend provides enough history."
        source={`Source: /reports/management (${data.period ?? '—'}) and /reports/payments. Amounts are integer cents from the backend; the UI only formats them.`}
        actions={
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
            <ExportAction
              label="Export recent payments (Excel)"
              disabled={!data.recentPayments}
              onExport={() => {
                if (!data.recentPayments) return;
                const meta = { period: data.period ?? 'period', scopeLabel };
                downloadXlsx(`${exportFileBase('recent-payments', meta)}.xlsx`, buildExportWorkbook(recentPaymentsSheets(data.recentPayments, meta), 'Recent payments'));
              }}
              onExportCsv={() => downloadCsv(`recent-payments-${data.period ?? 'period'}.csv`, recentPaymentsCsv(data.recentPayments ?? []))}
            />
            <ExportAction
              label="Export payment receipts (Excel)"
              disabled={!paymentRows}
              onExport={() => {
                if (!paymentRows) return;
                const meta = { period: data.period ?? 'period', scopeLabel };
                downloadXlsx(`${exportFileBase('payments', meta)}.xlsx`, buildExportWorkbook(paymentsSheets(paymentRows, meta), 'Confirmed payments'));
              }}
              onExportCsv={() => downloadCsv(`payments-${data.period ?? 'period'}.csv`, paymentsCsv(paymentRows ?? []))}
            />
          </Stack>
        }
      >
        <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 2 }}>
          <KpiCard
            label="Billed — selected period"
            value={formatMaybeCents(rent?.expectedCents)}
            note="Net charges due in this month"
            icon={<Banknote size={16} />}
            comparison={describeAmountComparison(data.comparisons?.billedCents)}
          />
          <KpiCard
            label="Collected — selected period"
            value={formatMaybeCents(rent?.collectedCents)}
            note="Applied to this month's charges"
            icon={<Wallet size={16} />}
            accent="success"
            comparison={describeAmountComparison(data.comparisons?.collectedCents)}
          />
          <KpiCard
            label="Open charges — selected period"
            value={formatMaybeCents(openPeriodCents)}
            note="Positive balances on this month's charges"
            icon={<TrendingUp size={16} />}
            accent="warning"
            comparison={describeAmountComparison(data.comparisons?.openPeriodBalanceCents)}
          />
          <KpiCard
            label="Collection rate"
            value={collectionRate}
            note="Collected ÷ billed (backend-calculated)"
            icon={<Percent size={16} />}
            comparison={describeRateComparison(data.comparisons?.collectionRate)}
          />
        </Box>

        <Box sx={{ mt: 2 }}>
          <ReportStatGrid>
            <ReportStat label="Billed (billed vs paid)" value={formatMaybeCents(billed)} />
            <ReportStat label="Paid" value={formatMaybeCents(paid)} tone="success" />
            <ReportStat label="Balance" value={formatMaybeCents(outstanding)} tone={(outstanding ?? 0) > 0 ? 'warning' : 'default'} />
            <ReportStat label="Adjustments" value={formatMaybeCents(adjustments)} />
            <ReportStat label="Previous-period arrears" value={formatMaybeCents(bvp?.previousArrearsCents)} />
            <ReportStat
              label="Total outstanding incl. arrears"
              value={formatMaybeCents(bvp?.totalOutstandingIncludingArrearsCents)}
              tone={(bvp?.totalOutstandingIncludingArrearsCents ?? 0) > 0 ? 'warning' : 'default'}
            />
            <ReportStat label="Previous period compared" value={data.comparisons?.previousPeriod ?? data.previousPeriod?.period ?? UNAVAILABLE} />
            <ReportStat label="Charges in period" value={formatMaybeNumber(data.statementSummary?.billableChargeCount)} />
          </ReportStatGrid>
          <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 1 }}>
            Comparison basis: {data.comparisons?.basis ?? 'Previous-period comparison not provided by this report response.'}
          </Typography>
        </Box>
      </ReportCard>

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: 'minmax(0, 1.15fr) minmax(0, 0.85fr)' }, gap: 2 }}>
        <Card sx={{ p: 2, minWidth: 0 }}>
          <ReportBarChart
            title="Billed vs collected by charge type (KES)"
            hint="Selected period · /reports/management billedVsPaid.byChargeType"
            data={chargeTypeData}
            series={[
              { key: 'Billed', color: '#006494' },
              { key: 'Paid', color: '#15803D' },
            ]}
            money
            unavailable={typeEntries === null}
            unavailableMessage="Charge-type breakdown is not available in this response."
            emptyMessage="No charge types recorded for this period."
            ariaLabel="Grouped bar chart of billed versus paid amounts by charge type"
          />
        </Card>
        <Card sx={{ p: 2, minWidth: 0 }}>
          <ReportBarChart
            title="Billed vs collected — last 6 periods (KES)"
            hint="Same estate scope and client; selected month is the latest point."
            data={trendData}
            series={[
              { key: 'Billed', color: '#006494' },
              { key: 'Collected', color: '#15803D' },
            ]}
            money
            unavailable={trendPoints === null}
            unavailableMessage="Trend data is not available in this response."
            emptyMessage="No charge history returned for the six selected periods."
            ariaLabel="Grouped bar chart of billed versus collected charges over the last six periods"
          />
        </Card>
      </Box>

      <Card sx={{ p: 2, minWidth: 0 }}>
        <Typography variant="subtitle1" component="h3" sx={{ mb: 0.5 }}>Billed versus paid by charge type</Typography>
        <Typography variant="caption" color="text.secondary" component="div" sx={{ mb: 1.5 }}>
          Source: /reports/management billedVsPaid. Balance is the positive charge balance for the period.
        </Typography>
        {typeEntries === null ? (
          <ReportEmpty title="Charge-type breakdown unavailable" description="The report response did not include byChargeType." />
        ) : typeEntries.length === 0 ? (
          <ReportEmpty title="No charges in this period" description="No RentCharge rows were returned for the selected scope and period." />
        ) : (
          <TableContainer>
            <Table size="small" aria-label="Billed versus paid by charge type">
              <TableHead>
                <TableRow>
                  <TableCell>Charge type</TableCell>
                  <TableCell align="right">Billed</TableCell>
                  <TableCell align="right">Adjustments</TableCell>
                  <TableCell align="right">Paid</TableCell>
                  <TableCell align="right">Balance</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {typeEntries.map(([type, slice]) => (
                  <TableRow key={type}>
                    <TableCell>{type}</TableCell>
                    <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{formatCents(slice.billedCents)}</TableCell>
                    <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{formatMaybeCents(slice.adjustmentsCents)}</TableCell>
                    <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{formatCents(slice.paidCents)}</TableCell>
                    <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{formatCents(slice.balanceCents)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </Card>

      <Card sx={{ p: 2, minWidth: 0 }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'flex-end' }} spacing={1} sx={{ mb: 1.5 }}>
          <Box>
            <Typography variant="subtitle1" component="h3">Payments in period</Typography>
            <Typography variant="caption" color="text.secondary" component="div">
              Source: /reports/payments · confirmed payments dated within {data.period ?? 'the selected period'} · latest 100 rows.
            </Typography>
          </Box>
          <Button component={Link} href="/payments" size="small" variant="outlined">Open Money In</Button>
        </Stack>
        {paymentsLoading && !payments ? (
          <Skeleton height={140} />
        ) : paymentsError && !payments ? (
          <Alert severity="warning" role="alert">
            {message(paymentsError, 'Payment records could not be loaded.')} Figures are hidden rather than guessed.
          </Alert>
        ) : !payments ? (
          <ReportEmpty title="Payment records unavailable" description="The payments report did not return a response." />
        ) : payments.length === 0 ? (
          <ReportEmpty title="No confirmed payments in this period" description="No Payment records were returned for this date range and estate scope." />
        ) : (
          <TableContainer>
            <Table size="small" aria-label="Confirmed payments in the selected period">
              <TableHead>
                <TableRow>
                  <TableCell>Date</TableCell>
                  <TableCell>Tenant</TableCell>
                  <TableCell>House / estate</TableCell>
                  <TableCell>Origin</TableCell>
                  <TableCell>Reference</TableCell>
                  <TableCell>Period</TableCell>
                  <TableCell align="right">Amount</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {payments.map((p) => (
                  <TableRow key={p._id}>
                    <TableCell sx={{ whiteSpace: 'nowrap' }}>{p.paymentDate ? dateFormat(p.paymentDate, 'DD MMM YYYY') : '—'}</TableCell>
                    <TableCell>{p.tenantName || '—'}</TableCell>
                    <TableCell>
                      <Typography variant="body2">{p.houseNumber || '—'}</Typography>
                      <Typography variant="caption" color="text.secondary">{p.estateName || p.estateId || '—'}</Typography>
                    </TableCell>
                    <TableCell>{[p.origin, p.tenderMethod].filter(Boolean).join(' · ') || '—'}</TableCell>
                    <TableCell>{p.paymentReference || '—'}</TableCell>
                    <TableCell>{p.period || '—'}</TableCell>
                    <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{formatCents(p.amountCents)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </Card>
    </Stack>
  );
}
