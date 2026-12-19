'use client';

import { Box, Card, Chip, Stack, Typography } from '@mui/material';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { PortfolioDashboard } from '@/lib/api/reports';
import { statusColors } from '@/theme/theme';
import { UNAVAILABLE } from '@/lib/formatting/currency';

const TOOLTIP_STYLE = { borderRadius: 10, border: '1px solid #E2E8F0', fontSize: 12 } as const;

function EmptyChart({ message }: { message: string }) {
  return (
    <Box sx={{ height: 240, display: 'grid', placeItems: 'center', bgcolor: '#F8FAFC', borderRadius: 2, px: 2 }}>
      <Typography variant="body2" color="text.secondary" textAlign="center">{message}</Typography>
    </Box>
  );
}

function ChartHeading({ title, hint }: { title: string; hint: string }) {
  return (
    <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} spacing={0.5} sx={{ mb: 1.25 }}>
      <Typography variant="subtitle2" component="h3">{title}</Typography>
      <Typography variant="caption" color="text.secondary">{hint}</Typography>
    </Stack>
  );
}

function truncateLabel(value: string, max = 14): string {
  return value.length > max ? `${value.slice(0, max - 2)}…` : value;
}

export function DashboardCharts({ data }: { data: PortfolioDashboard }) {
  const trendPoints = Array.isArray(data.trend)
    ? data.trend.filter(
        (point) => typeof point.billedCents === 'number' && typeof point.collectedCents === 'number'
      )
    : null;
  const trendData = trendPoints?.map((point) => ({
    period: point.period,
    Billed: Math.round(point.billedCents / 100),
    Collected: Math.round(point.collectedCents / 100),
  })) ?? [];

  const estateSlices = Array.isArray(data.byEstate)
    ? data.byEstate.filter((slice) => typeof slice.billedCents === 'number' && typeof slice.collectedCents === 'number')
    : null;
  const estateData = estateSlices?.map((slice) => ({
    name: truncateLabel(slice.name),
    Billed: Math.round(slice.billedCents / 100),
    Collected: Math.round(slice.collectedCents / 100),
  })) ?? [];

  const status = data.status;
  const statusSlices = [
    { name: 'Paid', value: status?.paid, color: statusColors.success },
    { name: 'Partial', value: status?.partial, color: statusColors.warning },
    { name: 'Unpaid', value: status?.unpaid, color: statusColors.error },
  ].flatMap((item) => (typeof item.value === 'number' ? [{ name: item.name, value: item.value, color: item.color }] : []));
  const statusHasCharges = statusSlices.some((slice) => slice.value > 0);

  const typeSlices = Array.isArray(data.byHouseType)
    ? data.byHouseType.filter((slice) => typeof slice.houses === 'number')
    : null;
  const typeData = typeSlices?.map((slice) => ({
    name: truncateLabel(slice.name),
    Houses: slice.houses,
    Occupied: slice.occupied,
    Vacant: slice.vacant,
  })) ?? [];

  return (
    <Stack spacing={2}>
      <Stack direction="row" justifyContent="space-between" alignItems="center">
        <Box>
          <Typography variant="subtitle1" component="h2">Portfolio analytics</Typography>
          <Typography variant="caption" color="text.secondary">
            Charts plot backend-supplied figures for the selected estate scope; no client-side aggregation.
          </Typography>
        </Box>
        <Chip size="small" label="6-period trend" variant="outlined" />
      </Stack>

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: 'minmax(0, 2fr) minmax(260px, 1fr)' }, gap: 2 }}>
        <Card sx={{ p: 2, minWidth: 0 }}>
          <ChartHeading
            title="Billed vs collected — last 6 periods (KES)"
            hint="Source: /reports/dashboard trend"
          />
          {trendPoints === null ? (
            <EmptyChart message="Trend data is not available in this response." />
          ) : trendData.length === 0 ? (
            <EmptyChart message="No charge history returned for the six selected periods." />
          ) : (
            <Box role="img" aria-label="Grouped bar chart of billed versus collected charges over the last six periods" sx={{ height: 260 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={trendData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                  <XAxis dataKey="period" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(value: number) => (Math.abs(value) >= 1000 ? `${Math.round(value / 1000)}k` : String(value))}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(148, 163, 184, 0.12)' }}
                    formatter={(value: unknown) => `KES ${Number(value).toLocaleString('en-KE')}`}
                    contentStyle={TOOLTIP_STYLE}
                  />
                  <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="Billed" fill="#006494" radius={[4, 4, 0, 0]} maxBarSize={30} />
                  <Bar dataKey="Collected" fill="#15803D" radius={[4, 4, 0, 0]} maxBarSize={30} />
                </BarChart>
              </ResponsiveContainer>
            </Box>
          )}
          <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 1 }}>
            Billed and collected are charge-period figures from RentCharge; missing trend points are never plotted as zero.
          </Typography>
        </Card>

        <Card sx={{ p: 2, minWidth: 0 }}>
          <ChartHeading title="Charge status" hint="Selected period" />
          {statusSlices.length === 0 ? (
            <EmptyChart message="Charge status counts are not available." />
          ) : !statusHasCharges ? (
            <EmptyChart message="No charges recorded for this period." />
          ) : (
            <>
              <Box role="img" aria-label="Donut chart of paid, partial and unpaid charge counts" sx={{ height: 190 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={statusSlices}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={50}
                      outerRadius={78}
                      paddingAngle={2}
                      stroke="#FFFFFF"
                      strokeWidth={2}
                    >
                      {statusSlices.map((slice) => (
                        <Cell key={slice.name} fill={slice.color} />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                  </PieChart>
                </ResponsiveContainer>
              </Box>
              <Stack direction="row" spacing={1.5} flexWrap="wrap" useFlexGap justifyContent="center">
                {statusSlices.map((slice) => (
                  <Stack key={slice.name} direction="row" spacing={0.75} alignItems="center">
                    <Box sx={{ width: 9, height: 9, borderRadius: '50%', bgcolor: slice.color }} aria-hidden="true" />
                    <Typography variant="caption" color="text.secondary">
                      {slice.name}{' '}
                      <Box component="span" fontWeight={700} color="text.primary">{slice.value}</Box>
                    </Typography>
                  </Stack>
                ))}
              </Stack>
            </>
          )}
        </Card>
      </Box>

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: 'minmax(0, 1.4fr) minmax(0, 1fr)' }, gap: 2 }}>
        <Card sx={{ p: 2, minWidth: 0 }}>
          <ChartHeading title="Billed vs collected by estate (KES)" hint="Selected period" />
          {estateSlices === null ? (
            <EmptyChart message="Estate breakdown is not available." />
          ) : estateData.length === 0 ? (
            <EmptyChart message="No estate data for this period." />
          ) : (
            <Box role="img" aria-label="Grouped bar chart of billed versus collected charges by estate" sx={{ height: 250 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={estateData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(value: number) => (Math.abs(value) >= 1000 ? `${Math.round(value / 1000)}k` : String(value))}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(148, 163, 184, 0.12)' }}
                    formatter={(value: unknown) => `KES ${Number(value).toLocaleString('en-KE')}`}
                    contentStyle={TOOLTIP_STYLE}
                  />
                  <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="Billed" fill="#006494" radius={[4, 4, 0, 0]} maxBarSize={36} />
                  <Bar dataKey="Collected" fill="#15803D" radius={[4, 4, 0, 0]} maxBarSize={36} />
                </BarChart>
              </ResponsiveContainer>
            </Box>
          )}
        </Card>

        <Card sx={{ p: 2, minWidth: 0 }}>
          <ChartHeading title="Houses by type" hint="Occupancy snapshot" />
          {typeSlices === null ? (
            <EmptyChart message="House type breakdown is not available." />
          ) : typeData.length === 0 ? (
            <EmptyChart message="No house type data returned." />
          ) : (
            <Box role="img" aria-label="Bar chart of houses, occupied and vacant counts by house type" sx={{ height: 250 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={typeData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} allowDecimals={false} />
                  <Tooltip cursor={{ fill: 'rgba(148, 163, 184, 0.12)' }} contentStyle={TOOLTIP_STYLE} />
                  <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="Occupied" stackId="occupancy" fill="#15803D" radius={[0, 0, 0, 0]} maxBarSize={32} />
                  <Bar dataKey="Vacant" stackId="occupancy" fill="#CBD5E1" radius={[4, 4, 0, 0]} maxBarSize={32} />
                </BarChart>
              </ResponsiveContainer>
            </Box>
          )}
          {typeSlices && typeData.length > 0 ? (
            <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 1 }}>
              Stacked bars show occupied and vacant active houses per type; any other status is excluded from the bars.
            </Typography>
          ) : null}
        </Card>
      </Box>
    </Stack>
  );
}
