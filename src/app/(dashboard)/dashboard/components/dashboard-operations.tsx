'use client';

import Link from 'next/link';
import {
  Box,
  Button,
  Card,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import type { PortfolioDashboard } from '@/lib/api/reports';
import { formatMaybeCents, formatMaybeNumber, UNAVAILABLE } from '@/lib/formatting/currency';
import { formatMilliFixed } from '@/features/utilities/utility-format';
import { dateFormat } from '@/lib/dates/period';
import { ReportEmpty, ReportStat, ReportStatGrid } from '@/features/reports/report-ui';

export function DashboardOperations({ data }: { data: PortfolioDashboard }) {
  const operations = data.operations;
  const movements = data.tenancyMovements;
  const portfolio = data.portfolio;
  const byEstate = data.byEstate;

  const waterText = typeof operations?.waterConsumptionMilli === 'number'
    ? `${formatMilliFixed(operations.waterConsumptionMilli)} m³`
    : UNAVAILABLE;
  const electricityText = typeof operations?.electricityConsumptionMilli === 'number'
    ? `${formatMilliFixed(operations.electricityConsumptionMilli)} kWh`
    : UNAVAILABLE;
  const unclassified =
    typeof operations?.unclassifiedHouses === 'number'
      ? operations.unclassifiedHouses
      : portfolio?.unclassifiedHouses;

  return (
    <Stack spacing={2}>
      <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'flex-end' }} spacing={1}>
        <Box>
          <Typography variant="subtitle1" component="h2">Property operations</Typography>
          <Typography variant="caption" color="text.secondary">
            Occupancy, tenancy movements and utility readiness for the selected month.
          </Typography>
        </Box>
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
          <Button component={Link} href="/reports#occupancy" size="small" variant="outlined">Occupancy &amp; tenancy</Button>
          <Button component={Link} href="/reports#utilities" size="small" variant="outlined">Utilities report</Button>
        </Stack>
      </Stack>

      <ReportStatGrid>
        <ReportStat
          label="Occupied / vacant"
          value={`${formatMaybeNumber(portfolio?.occupiedHouses ?? data.houses?.occupied)} / ${formatMaybeNumber(portfolio?.vacantHouses ?? data.houses?.vacant)}`}
          hint={typeof portfolio?.occupancyRatePercent === 'number' ? `${portfolio.occupancyRatePercent}% occupancy` : 'Occupancy rate not available'}
        />
        <ReportStat
          label="Pending utility readings"
          value={formatMaybeNumber(operations?.pendingUtilityReadings)}
          hint="RECORDED readings awaiting approval"
          tone={(operations?.pendingUtilityReadings ?? 0) > 0 ? 'warning' : 'default'}
        />
        <ReportStat
          label="Utility billed / balance"
          value={`${formatMaybeCents(operations?.utilityBilledCents)} / ${formatMaybeCents(operations?.utilityBalanceCents)}`}
          hint="Selected period utility charges"
        />
        <ReportStat label="Water consumption" value={waterText} hint="Approved readings" />
        <ReportStat label="Electricity consumption" value={electricityText} hint="Approved readings" />
        <ReportStat
          label="Unclassified houses"
          value={formatMaybeNumber(unclassified)}
          hint="Active houses without a house type"
          tone={(unclassified ?? 0) > 0 ? 'warning' : 'default'}
        />
      </ReportStatGrid>

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: '1.15fr 0.85fr' }, gap: 2 }}>
        <Card sx={{ p: 2, minWidth: 0 }}>
          <Typography variant="subtitle2" component="h3" sx={{ mb: 1.25 }}>Occupancy by estate</Typography>
          {!Array.isArray(byEstate) ? (
            <ReportEmpty title="Estate occupancy unavailable" description="The reporting response did not include an estate breakdown." />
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
                      <TableCell align="right">
                        {typeof row.occupancyRatePercent === 'number' ? `${row.occupancyRatePercent}%` : UNAVAILABLE}
                      </TableCell>
                      <TableCell align="right">{formatMaybeNumber(row.tenants)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </Card>

        <Card sx={{ p: 2, minWidth: 0 }}>
          <Typography variant="subtitle2" component="h3" sx={{ mb: 1.25 }}>Tenancy movements</Typography>
          {!movements ? (
            <ReportEmpty
              title="Tenancy movement history unavailable"
              description="The reporting response did not include tenancy movements; this is not the same as zero moves."
            />
          ) : (
            <>
              <ReportStatGrid>
                <ReportStat label="Move-ins" value={formatMaybeNumber(movements.moveIns)} />
                <ReportStat label="Move-outs" value={formatMaybeNumber(movements.moveOuts)} />
                <ReportStat
                  label="Net change"
                  value={typeof movements.netChange === 'number'
                    ? `${movements.netChange > 0 ? '+' : ''}${movements.netChange}`
                    : UNAVAILABLE}
                  tone={movements.netChange > 0 ? 'success' : movements.netChange < 0 ? 'warning' : 'default'}
                />
              </ReportStatGrid>
              {movements.rows.length === 0 ? (
                <Box sx={{ mt: 1.5 }}>
                  <ReportEmpty title="No tenancy moves in this month" />
                </Box>
              ) : (
                <TableContainer sx={{ mt: 1.5 }}>
                  <Table size="small" aria-label="Recent tenancy movements">
                    <TableHead>
                      <TableRow>
                        <TableCell>Date</TableCell>
                        <TableCell>Move</TableCell>
                        <TableCell>Tenant</TableCell>
                        <TableCell>House</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {movements.rows.slice(0, 6).map((row) => (
                        <TableRow key={`${row.type}:${String(row.id)}:${row.occurredAt}`}>
                          <TableCell>{dateFormat(row.occurredAt, 'DD MMM YYYY')}</TableCell>
                          <TableCell>{row.type === 'MOVE_IN' ? 'Move in' : 'Move out'}</TableCell>
                          <TableCell>{row.tenantName || '—'}</TableCell>
                          <TableCell>{row.houseNumber || '—'}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>
              )}
              {movements.rows.length > 6 ? (
                <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 1 }}>
                  Showing the latest 6 of {movements.rows.length} movements returned for this month.
                </Typography>
              ) : null}
            </>
          )}
        </Card>
      </Box>
    </Stack>
  );
}
