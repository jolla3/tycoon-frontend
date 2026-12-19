'use client';

import Link from 'next/link';
import { Alert, Box, Button, Card, Skeleton, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography } from '@mui/material';
import type { UtilitiesReport } from '@/lib/api/reports';
import { ApiError } from '@/lib/api/client';
import { formatMaybeCents, formatMaybeNumber } from '@/lib/formatting/currency';
import { formatMilliFixed } from '@/features/utilities/utility-format';
import { utilitySections, rateDisplay } from '@/features/reports/reports-v2';
import { ReportBarChart } from '@/features/reports/report-charts';
import { ReportCard, ReportEmpty, ReportStat, ReportStatGrid, ExportAction } from '@/features/reports/report-ui';
import { downloadCsv } from '@/features/reports/export-csv';
import { utilityChargesCsv, utilitySummaryCsv, pendingReadingsCsv, utilityRatesCsv } from '@/features/reports/exports';
import { buildExportWorkbook, exportFileBase, pendingReadingsSheets, utilityChargesSheets, utilityRatesSheets, utilitySummarySheets } from '@/features/reports/xlsx-exports';
import { downloadXlsx } from '@/lib/export/xlsx';

function errText(error: unknown): string {
  return error instanceof ApiError ? error.message : 'The utility report could not be loaded.';
}

export function UtilitiesTab({
  data,
  loading,
  error,
  period,
  scopeLabel = 'Selected estate scope',
}: {
  data?: UtilitiesReport;
  loading: boolean;
  error: unknown;
  period: string;
  scopeLabel?: string;
}) {
  if (loading && !data) {
    return <Card sx={{ p: 2 }} aria-busy="true"><Skeleton height={220} /></Card>;
  }
  if (error && !data) {
    return <Alert severity="error" role="alert">{errText(error)} Figures are hidden rather than guessed.</Alert>;
  }
  if (!data) {
    return <Alert severity="warning" role="alert">Utility data is not available for {period} and the selected estate scope.</Alert>;
  }

  const sections = utilitySections(data);
  const totals = data.totals;
  const byTypeChart = sections
    .filter((section) => section.available)
    .map((section) => ({
      name: section.utilityType === 'WATER' ? 'Water' : 'Electricity',
      Billed: Math.round(section.billedCents / 100),
      Paid: Math.round(section.paidCents / 100),
      Adjustments: Math.round(section.adjustmentsCents / 100),
    }));
  const hasTypeChartData = sections.some((section) => section.available);

  return (
    <Stack spacing={3}>
      <ReportCard
        title="Utility consumption and billing"
        description="Consumption comes only from APPROVED meter readings. Water (m³) and electricity (kWh) are separate dimensions and are never added together. Money columns include metered and manual charges plus adjustments."
        source={`Source: /reports/utilities · period ${data.period ?? period}. Readings are stored in milli-units and displayed to 3 decimal places; amounts are integer cents returned by the backend.`}
        actions={
          <ExportAction
            label="Export summary (Excel)"
            disabled={false}
            onExport={() => {
              const meta = { period: data.period ?? period, scopeLabel };
              downloadXlsx(`${exportFileBase('utility-summary', meta)}.xlsx`, buildExportWorkbook(utilitySummarySheets(data, meta), 'Utility summary'));
            }}
            onExportCsv={() => downloadCsv(`utility-summary-${data.period ?? period}.csv`, utilitySummaryCsv(data))}
          />
        }
      >
        <ReportStatGrid>
          <ReportStat label="Total utility billed" value={formatMaybeCents(totals?.billedCents)} />
          <ReportStat label="Adjustments" value={formatMaybeCents(totals?.adjustmentsCents)} />
          <ReportStat label="Paid" value={formatMaybeCents(totals?.paidCents)} tone="success" />
          <ReportStat
            label="Balance"
            value={formatMaybeCents(totals?.balanceCents)}
            tone={(totals?.balanceCents ?? 0) > 0 ? 'warning' : 'default'}
          />
          <ReportStat label="Utility charges" value={formatMaybeNumber(totals?.chargeCount)} />
          <ReportStat label="Approved readings" value={formatMaybeNumber(totals?.readingCount)} />
          <ReportStat
            label="Pending readings"
            value={formatMaybeNumber(totals?.pendingReadingCount ?? data.pendingReadingCount)}
            tone={(data.pendingReadingCount ?? 0) > 0 ? 'warning' : 'default'}
          />
          <ReportStat label="Adjustment entries" value={formatMaybeNumber(data.adjustmentCount)} />
        </ReportStatGrid>
      </ReportCard>

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: 'repeat(2, minmax(0, 1fr))' }, gap: 2 }}>
        {sections.map((section) => (
          <Card key={section.utilityType} sx={{ p: 2, minWidth: 0 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={1} sx={{ mb: 1 }}>
              <Box>
                <Typography variant="subtitle1" component="h3">
                  {section.utilityType === 'WATER' ? 'Water' : 'Electricity'} ({section.unit})
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  Consumption from approved readings in this period
                </Typography>
              </Box>
              {!section.available ? <Alert severity="warning" sx={{ py: 0 }}>No {section.utilityType.toLowerCase()} figures returned</Alert> : null}
            </Stack>
            <Typography
              component="div"
              sx={{ fontFamily: '"IBM Plex Mono", monospace', fontSize: '1.35rem', fontWeight: 700, mb: 1.25 }}
            >
              {section.available ? `${section.consumptionText} ${section.unit}` : 'Not available'}
            </Typography>
            <ReportStatGrid>
              <ReportStat label="Billed" value={section.available ? formatMaybeCents(section.billedCents) : 'Not available'} />
              <ReportStat label="Metered billed" value={section.available ? formatMaybeCents(section.meteredBilledCents) : 'Not available'} />
              <ReportStat label="Manual billed" value={section.available ? formatMaybeCents(section.manualBilledCents) : 'Not available'} />
              <ReportStat label="Adjustments" value={section.available ? formatMaybeCents(section.adjustmentsCents) : 'Not available'} />
              <ReportStat label="Paid" value={section.available ? formatMaybeCents(section.paidCents) : 'Not available'} tone="success" />
              <ReportStat label="Balance" value={section.available ? formatMaybeCents(section.balanceCents) : 'Not available'} />
              <ReportStat label="Charges" value={section.available ? formatMaybeNumber(section.chargeCount) : 'Not available'} />
              <ReportStat label="Readings" value={section.available ? formatMaybeNumber(section.readingCount) : 'Not available'} />
            </ReportStatGrid>
          </Card>
        ))}
      </Box>

      <Card sx={{ p: 2, minWidth: 0 }}>
        <ReportBarChart
          title="Utility billed vs paid by type (KES)"
          hint="Selected period · backend utility money totals. Water and electricity are separate categories."
          data={byTypeChart}
          series={[
            { key: 'Billed', color: '#006494' },
            { key: 'Paid', color: '#15803D' },
            { key: 'Adjustments', color: '#B45309' },
          ]}
          money
          unavailable={!hasTypeChartData}
          unavailableMessage="Utility type totals are not available in this response."
          emptyMessage="No utility charges were recorded for this period."
          ariaLabel="Grouped bar chart of billed, paid and adjustments for water and electricity"
        />
      </Card>

      <Card sx={{ p: 2, minWidth: 0 }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'flex-start' }} spacing={1} sx={{ mb: 1.5 }}>
          <Box>
            <Typography variant="subtitle1" component="h3">Consumption and balance by estate</Typography>
            <Typography variant="caption" color="text.secondary" component="div">
              Source: /reports/utilities byEstate · separate units per utility.
            </Typography>
          </Box>
        </Stack>
        {!Array.isArray(data.byEstate) ? (
          <ReportEmpty title="Estate utility breakdown unavailable" description="The report response did not include byEstate." />
        ) : data.byEstate.length === 0 ? (
          <ReportEmpty title="No estate utility rows" description="No estate utility activity was returned for this period and scope." />
        ) : (
          <TableContainer>
            <Table size="small" aria-label="Utility consumption by estate">
              <TableHead>
                <TableRow>
                  <TableCell>Estate</TableCell>
                  <TableCell align="right">Water (m³)</TableCell>
                  <TableCell align="right">Water billed</TableCell>
                  <TableCell align="right">Water balance</TableCell>
                  <TableCell align="right">Electricity (kWh)</TableCell>
                  <TableCell align="right">Electricity billed</TableCell>
                  <TableCell align="right">Electricity balance</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {data.byEstate.map((row) => (
                  <TableRow key={row.estateId}>
                    <TableCell>{row.estateName || row.estateId}</TableCell>
                    <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{formatMilliFixed(row.WATER?.consumptionMilli)}</TableCell>
                    <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{formatMaybeCents(row.WATER?.billedCents)}</TableCell>
                    <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{formatMaybeCents(row.WATER?.balanceCents)}</TableCell>
                    <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{formatMilliFixed(row.ELECTRICITY?.consumptionMilli)}</TableCell>
                    <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{formatMaybeCents(row.ELECTRICITY?.billedCents)}</TableCell>
                    <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{formatMaybeCents(row.ELECTRICITY?.balanceCents)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </Card>

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: 'minmax(0, 1fr) minmax(0, 1fr)' }, gap: 2 }}>
        <Card sx={{ p: 2, minWidth: 0 }}>
          <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'flex-start' }} spacing={1} sx={{ mb: 1.5 }}>
            <Box>
              <Typography variant="subtitle1" component="h3">Rates used (effective-dated)</Typography>
              <Typography variant="caption" color="text.secondary" component="div">
                Source: /reports/utilities rates · rate versions are immutable once effective.
              </Typography>
            </Box>
            <ExportAction
              label="Export rates (Excel)"
              disabled={!Array.isArray(data.rates)}
              onExport={() => {
                const meta = { period: data.period ?? period, scopeLabel };
                downloadXlsx(`${exportFileBase('utility-rates', meta)}.xlsx`, buildExportWorkbook(utilityRatesSheets(data, meta), 'Utility rates'));
              }}
              onExportCsv={() => downloadCsv(`utility-rates-${data.period ?? period}.csv`, utilityRatesCsv(data))}
            />
          </Stack>
          {!Array.isArray(data.rates) ? (
            <ReportEmpty title="Utility rates unavailable" description="The report response did not include utility rates." />
          ) : data.rates.length === 0 ? (
            <ReportEmpty title="No utility rates recorded" description="No effective-dated utility rates exist for this estate scope." />
          ) : (
            <TableContainer>
              <Table size="small" aria-label="Utility rates">
                <TableHead>
                  <TableRow>
                    <TableCell>Estate</TableCell>
                    <TableCell>Utility</TableCell>
                    <TableCell>Effective from</TableCell>
                    <TableCell>Version</TableCell>
                    <TableCell align="right">Rate</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {data.rates.map((rate) => (
                    <TableRow key={rate.id}>
                      <TableCell>{rate.estateName || rate.estateId}</TableCell>
                      <TableCell>{rate.utilityType}</TableCell>
                      <TableCell>{rate.effectiveFromPeriod}</TableCell>
                      <TableCell>v{rate.version}</TableCell>
                      <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{rateDisplay(rate)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </Card>

        <Card sx={{ p: 2, minWidth: 0 }}>
          <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'flex-start' }} spacing={1} sx={{ mb: 1.5 }}>
            <Box>
              <Typography variant="subtitle1" component="h3">
                Pending readings ({formatMaybeNumber(data.pendingReadingCount ?? data.pendingReadings?.length)})
              </Typography>
              <Typography variant="caption" color="text.secondary" component="div">
                RECORDED readings awaiting approval for this period and scope.
              </Typography>
            </Box>
            <ExportAction
              label="Export pending readings (Excel)"
              disabled={!Array.isArray(data.pendingReadings)}
              onExport={() => {
                const meta = { period: data.period ?? period, scopeLabel };
                downloadXlsx(`${exportFileBase('pending-readings', meta)}.xlsx`, buildExportWorkbook(pendingReadingsSheets(data, meta), 'Pending readings'));
              }}
              onExportCsv={() => downloadCsv(`pending-readings-${data.period ?? period}.csv`, pendingReadingsCsv(data))}
            />
          </Stack>
          {!Array.isArray(data.pendingReadings) ? (
            <ReportEmpty title="Pending readings unavailable" description="The report response did not include pending readings." />
          ) : data.pendingReadings.length === 0 ? (
            <ReportEmpty title="No pending readings" description="No RECORDED readings are waiting for approval in this period and scope." />
          ) : (
            <TableContainer>
              <Table size="small" aria-label="Pending readings">
                <TableHead>
                  <TableRow>
                    <TableCell>House</TableCell>
                    <TableCell>Utility</TableCell>
                    <TableCell>Period</TableCell>
                    <TableCell>Kind</TableCell>
                    <TableCell align="right">Reading</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {data.pendingReadings.slice(0, 100).map((reading) => (
                    <TableRow key={reading.id}>
                      <TableCell>
                        <Typography variant="body2">{reading.houseNumber || reading.houseId}</Typography>
                        <Typography variant="caption" color="text.secondary">{reading.estateName || reading.estateId}</Typography>
                      </TableCell>
                      <TableCell>{reading.utilityType}</TableCell>
                      <TableCell>{reading.period}</TableCell>
                      <TableCell>{reading.kind}</TableCell>
                      <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                        {formatMilliFixed(reading.readingMilli)} {reading.utilityType === 'ELECTRICITY' ? 'kWh' : 'm³'}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </Card>
      </Box>

      <Card sx={{ p: 2, minWidth: 0 }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'flex-start' }} spacing={1} sx={{ mb: 1.5 }}>
          <Box>
            <Typography variant="subtitle1" component="h3">Utility charge rows ({formatMaybeNumber(data.houses?.length)})</Typography>
            <Typography variant="caption" color="text.secondary" component="div">
              Source: /reports/utilities houses · charge-level rows. Adjustments are shown separately from billed amounts.
            </Typography>
          </Box>
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
            <ExportAction
              label="Export charges (Excel)"
              disabled={!Array.isArray(data.houses)}
              onExport={() => {
                const meta = { period: data.period ?? period, scopeLabel };
                downloadXlsx(`${exportFileBase('utility-charges', meta)}.xlsx`, buildExportWorkbook(utilityChargesSheets(data, meta), 'Utility charge rows'));
              }}
              onExportCsv={() => downloadCsv(`utility-charges-${data.period ?? period}.csv`, utilityChargesCsv(data))}
            />
            <Button component={Link} href="/estates/workspace" size="small" variant="outlined">Utility rates workspace</Button>
          </Stack>
        </Stack>
        {!Array.isArray(data.houses) ? (
          <ReportEmpty title="Utility charge rows unavailable" description="The report response did not include utility charge rows." />
        ) : data.houses.length === 0 ? (
          <ReportEmpty title="No utility charge rows" description="No utility charges were billed for this period and estate scope." />
        ) : (
          <>
            <TableContainer>
              <Table size="small" aria-label="Utility charge rows">
                <TableHead>
                  <TableRow>
                    <TableCell>House</TableCell>
                    <TableCell>Utility</TableCell>
                    <TableCell>Period</TableCell>
                    <TableCell>Method</TableCell>
                    <TableCell align="right">Consumption</TableCell>
                    <TableCell align="right">Billed</TableCell>
                    <TableCell align="right">Adjustments</TableCell>
                    <TableCell align="right">Paid</TableCell>
                    <TableCell align="right">Balance</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {data.houses.slice(0, 100).map((row) => (
                    <TableRow key={row.chargeId}>
                      <TableCell>
                        <Typography variant="body2">{row.houseNumber || row.houseId}</Typography>
                        <Typography variant="caption" color="text.secondary">{row.estateName || row.estateId}</Typography>
                      </TableCell>
                      <TableCell>{row.utilityType}</TableCell>
                      <TableCell>{row.period}</TableCell>
                      <TableCell>{row.billingMethod}</TableCell>
                      <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                        {formatMilliFixed(row.consumptionMilli)} {row.utilityType === 'ELECTRICITY' ? 'kWh' : 'm³'}
                      </TableCell>
                      <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{formatMaybeCents(row.billedCents)}</TableCell>
                      <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{formatMaybeCents(row.adjustmentsCents)}</TableCell>
                      <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{formatMaybeCents(row.paidCents)}</TableCell>
                      <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{formatMaybeCents(row.balanceCents)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
            {data.houses.length > 100 ? (
              <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 1 }}>
                Showing the first 100 of {data.houses.length} rows. Export the CSV for the full list.
              </Typography>
            ) : null}
          </>
        )}
      </Card>
    </Stack>
  );
}
