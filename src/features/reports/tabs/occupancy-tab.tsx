'use client';

import Link from 'next/link';
import { Alert, Box, Button, Card, Skeleton, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography } from '@mui/material';
import type { ManagementReport } from '@/lib/api/reports';
import { KpiCard } from '@/components/data-display/kpi-card';
import { formatMaybeNumber, UNAVAILABLE } from '@/lib/formatting/currency';
import { describeRateComparison } from '@/lib/formatting/comparison';
import { ApiError } from '@/lib/api/client';
import { dateFormat } from '@/lib/dates/period';
import { ReportCard, ReportEmpty, ReportStat, ReportStatGrid, ExportAction } from '@/features/reports/report-ui';
import { ReportBarChart } from '@/features/reports/report-charts';
import { downloadCsv } from '@/features/reports/export-csv';
import { tenancyMovementsCsv } from '@/features/reports/exports';
import { buildExportWorkbook, exportFileBase, tenancyMovementsSheets } from '@/features/reports/xlsx-exports';
import { downloadXlsx } from '@/lib/export/xlsx';

export function OccupancyTab({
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
    const text = error instanceof ApiError ? error.message : 'The occupancy report could not be loaded.';
    return <Alert severity="error" role="alert">{text} Figures are hidden rather than guessed.</Alert>;
  }
  if (!data) {
    return <Alert severity="warning">Occupancy data is not available for this period and scope.</Alert>;
  }

  const p = data.portfolio;
  const byEstate = data.byEstate;
  const byHouseType = data.byHouseType;
  const movements = data.tenancyMovements;
  const occupancyComparison = describeRateComparison(data.comparisons?.occupancyRate);

  const estateChartData = (byEstate ?? []).map((row) => ({
    name: row.name,
    Occupied: row.occupied,
    Vacant: row.vacant,
  }));
  const typeChartData = (byHouseType ?? []).map((row) => ({
    name: row.name,
    Occupied: row.occupied,
    Vacant: row.vacant,
  }));

  const occupancyRate = typeof p?.occupancyRatePercent === 'number' ? `${p.occupancyRatePercent}%` : UNAVAILABLE;

  return (
    <Stack spacing={3}>
      <ReportCard
        title="Occupancy & tenancy"
        description="Current occupancy is a snapshot of active House records; occupancy movements come from immutable Tenancy start and end records in the selected Nairobi calendar month."
        source={`Source: /reports/management (${data.period ?? '—'}) portfolio, byEstate, byHouseType and tenancyMovements.`}
        actions={
          <ExportAction
            label="Export tenancy movements (Excel)"
            disabled={!movements}
            onExport={() => {
              if (!movements) return;
              const meta = { period: movements.period ?? data.period ?? 'period', scopeLabel };
              downloadXlsx(`${exportFileBase('tenancy-movements', meta)}.xlsx`, buildExportWorkbook(tenancyMovementsSheets(movements, meta), 'Tenancy movements'));
            }}
            onExportCsv={() => downloadCsv(`tenancy-movements-${data.period ?? 'period'}.csv`, tenancyMovementsCsv(movements ?? { period: data.period ?? '', moveIns: 0, moveOuts: 0, netChange: 0, totalEvents: 0, rows: [] }))}
          />
        }
      >
        <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 2 }}>
          <KpiCard
            label="Occupancy rate"
            value={occupancyRate}
            note={`${formatMaybeNumber(p?.occupiedHouses)} occupied of ${formatMaybeNumber(p?.houseCount)} active houses`}
            accent="primary"
            comparison={occupancyComparison}
          />
          <KpiCard label="Vacant houses" value={formatMaybeNumber(p?.vacantHouses)} note="Active houses marked vacant" accent={(p?.vacantHouses ?? 0) > 0 ? 'warning' : 'neutral'} />
          <KpiCard label="Active tenants" value={formatMaybeNumber(p?.tenantCount)} note={`${formatMaybeNumber(p?.estateCount)} estate(s) in scope`} accent="neutral" />
          <KpiCard label="Unclassified houses" value={formatMaybeNumber(p?.unclassifiedHouses)} note="Active houses without a house type" accent={(p?.unclassifiedHouses ?? 0) > 0 ? 'warning' : 'neutral'} />
        </Box>

        <Box sx={{ mt: 2 }}>
          <ReportStatGrid>
            <ReportStat label="Estates" value={formatMaybeNumber(p?.estateCount)} />
            <ReportStat label="Active houses" value={formatMaybeNumber(p?.houseCount)} />
            <ReportStat label="Occupied" value={formatMaybeNumber(p?.occupiedHouses)} tone="success" />
            <ReportStat label="Vacant" value={formatMaybeNumber(p?.vacantHouses)} tone={(p?.vacantHouses ?? 0) > 0 ? 'warning' : 'default'} />
            <ReportStat label="House types" value={formatMaybeNumber(p?.houseTypeCount)} />
            <ReportStat label="Net tenancy change" value={movements ? `${movements.netChange > 0 ? '+' : ''}${movements.netChange}` : UNAVAILABLE} />
          </ReportStatGrid>
          <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 1 }}>
            {occupancyComparison && !occupancyComparison.available
              ? `Previous-period comparison unavailable: ${occupancyComparison.reason}`
              : 'Occupancy rate is current snapshot only; no historical occupancy snapshots are stored.'}
          </Typography>
        </Box>
      </ReportCard>

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: 'repeat(2, minmax(0, 1fr))' }, gap: 2 }}>
        <Card sx={{ p: 2, minWidth: 0 }}>
          <ReportBarChart
            title="Occupancy by estate"
            hint="Current snapshot · stacked occupied and vacant active houses"
            data={estateChartData}
            series={[
              { key: 'Occupied', color: '#15803D' },
              { key: 'Vacant', color: '#CBD5E1' },
            ]}
            stacked
            unavailable={!Array.isArray(byEstate)}
            unavailableMessage="Estate occupancy breakdown is not available in this response."
            emptyMessage="No active estates returned for this scope."
            ariaLabel="Stacked bar chart of occupied and vacant houses by estate"
          />
        </Card>
        <Card sx={{ p: 2, minWidth: 0 }}>
          <ReportBarChart
            title="Houses by type"
            hint="Current snapshot · other house statuses are excluded from the bars"
            data={typeChartData}
            series={[
              { key: 'Occupied', color: '#15803D' },
              { key: 'Vacant', color: '#CBD5E1' },
            ]}
            stacked
            unavailable={!Array.isArray(byHouseType)}
            unavailableMessage="House type breakdown is not available in this response."
            emptyMessage="No house types with active houses returned."
            ariaLabel="Stacked bar chart of occupied and vacant houses by house type"
          />
        </Card>
      </Box>

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: 'repeat(2, minmax(0, 1fr))' }, gap: 2 }}>
        <Card sx={{ p: 2, minWidth: 0 }}>
          <Typography variant="subtitle1" component="h3" sx={{ mb: 1 }}>Occupancy by estate</Typography>
          {!Array.isArray(byEstate) ? (
            <ReportEmpty title="Estate occupancy unavailable" description="The report response did not include byEstate." />
          ) : byEstate.length === 0 ? (
            <ReportEmpty title="No active estates in scope" />
          ) : (
            <TableContainer>
              <Table size="small" aria-label="Occupancy by estate">
                <TableHead>
                  <TableRow>
                    <TableCell>Estate</TableCell>
                    <TableCell align="right">Houses</TableCell>
                    <TableCell align="right">Occupied</TableCell>
                    <TableCell align="right">Vacant</TableCell>
                    <TableCell align="right">Occupancy</TableCell>
                    <TableCell align="right">Tenants</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {byEstate.map((row, index) => (
                    <TableRow key={row.estateId ? String(row.estateId) : `${row.name}-${index}`}>
                      <TableCell>{row.name}</TableCell>
                      <TableCell align="right">{formatMaybeNumber(row.houses)}</TableCell>
                      <TableCell align="right">{formatMaybeNumber(row.occupied)}</TableCell>
                      <TableCell align="right">{formatMaybeNumber(row.vacant)}</TableCell>
                      <TableCell align="right">{typeof row.occupancyRatePercent === 'number' ? `${row.occupancyRatePercent}%` : UNAVAILABLE}</TableCell>
                      <TableCell align="right">{formatMaybeNumber(row.tenants)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </Card>
        <Card sx={{ p: 2, minWidth: 0 }}>
          <Typography variant="subtitle1" component="h3" sx={{ mb: 1 }}>Occupancy by house type</Typography>
          {!Array.isArray(byHouseType) ? (
            <ReportEmpty title="House type occupancy unavailable" description="The report response did not include byHouseType." />
          ) : byHouseType.length === 0 ? (
            <ReportEmpty title="No house type rows returned" />
          ) : (
            <TableContainer>
              <Table size="small" aria-label="Occupancy by house type">
                <TableHead>
                  <TableRow>
                    <TableCell>Type</TableCell>
                    <TableCell align="right">Houses</TableCell>
                    <TableCell align="right">Occupied</TableCell>
                    <TableCell align="right">Vacant</TableCell>
                    <TableCell align="right">Occupancy</TableCell>
                    <TableCell align="right">Billed</TableCell>
                    <TableCell align="right">Collected</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {byHouseType.map((row) => (
                    <TableRow key={row.name}>
                      <TableCell>{row.name}</TableCell>
                      <TableCell align="right">{formatMaybeNumber(row.houses)}</TableCell>
                      <TableCell align="right">{formatMaybeNumber(row.occupied)}</TableCell>
                      <TableCell align="right">{formatMaybeNumber(row.vacant)}</TableCell>
                      <TableCell align="right">{typeof row.occupancyRatePercent === 'number' ? `${row.occupancyRatePercent}%` : UNAVAILABLE}</TableCell>
                      <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{formatMaybeNumber(row.billedCents)}</TableCell>
                      <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{formatMaybeNumber(row.collectedCents)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}
          <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 1 }}>
            Billed and collected columns are integer cents from the backend.
          </Typography>
        </Card>
      </Box>

      <Card sx={{ p: 2, minWidth: 0 }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'flex-end' }} spacing={1} sx={{ mb: 1.5 }}>
          <Box>
            <Typography variant="subtitle1" component="h3">Tenancy movements</Typography>
            <Typography variant="caption" color="text.secondary" component="div">
              Source: /reports/management tenancyMovements · tenancies that started or ended in {movements?.period ?? data.period ?? 'the selected period'} (excluding VOID records).
            </Typography>
          </Box>
          <Button component={Link} href="/tenants" size="small" variant="outlined">Open tenants</Button>
        </Stack>
        {!movements ? (
          <ReportEmpty
            title="Tenancy movement history unavailable"
            description="The report response did not include tenancy movements. This is not the same as zero moves."
          />
        ) : (
          <>
            <ReportStatGrid>
              <ReportStat label="Move-ins" value={formatMaybeNumber(movements.moveIns)} />
              <ReportStat label="Move-outs" value={formatMaybeNumber(movements.moveOuts)} />
              <ReportStat
                label="Net change"
                value={`${movements.netChange > 0 ? '+' : ''}${movements.netChange}`}
                tone={movements.netChange > 0 ? 'success' : movements.netChange < 0 ? 'warning' : 'default'}
              />
              <ReportStat label="Movement events" value={formatMaybeNumber(movements.totalEvents)} />
            </ReportStatGrid>
            <Box sx={{ mt: 1.5 }}>
              {movements.rows.length === 0 ? (
                <ReportEmpty title="No tenancy moves in this month" description="No tenancy start or end timestamps fall inside the selected month." />
              ) : (
                <TableContainer>
                  <Table size="small" aria-label="Tenancy movements">
                    <TableHead>
                      <TableRow>
                        <TableCell>Date</TableCell>
                        <TableCell>Movement</TableCell>
                        <TableCell>Tenant</TableCell>
                        <TableCell>House / estate</TableCell>
                        <TableCell>Tenancy status</TableCell>
                        <TableCell>Close reason</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {movements.rows.map((row) => (
                        <TableRow key={`${row.type}:${String(row.id)}:${row.occurredAt}`}>
                          <TableCell sx={{ whiteSpace: 'nowrap' }}>
                            {row.occurredAt ? dateFormat(row.occurredAt, 'DD MMM YYYY') : '—'}
                          </TableCell>
                          <TableCell>{row.type === 'MOVE_IN' ? 'Move in' : 'Move out'}</TableCell>
                          <TableCell>{row.tenantName || '—'}</TableCell>
                          <TableCell>
                            <Typography variant="body2">{row.houseNumber || '—'}</Typography>
                            <Typography variant="caption" color="text.secondary">{row.estateName || row.estateId || '—'}</Typography>
                          </TableCell>
                          <TableCell>{row.status || '—'}</TableCell>
                          <TableCell>{row.closeReason || '—'}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>
              )}
            </Box>
          </>
        )}
      </Card>
    </Stack>
  );
}
