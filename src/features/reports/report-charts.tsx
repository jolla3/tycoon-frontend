'use client';

import { Box, Typography } from '@mui/material';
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

const TOOLTIP_STYLE = { borderRadius: 10, border: '1px solid #E2E8F0', fontSize: 12 } as const;

export interface ReportChartSeries {
  key: string;
  label?: string;
  color: string;
  stackId?: string;
}

function shortLabel(value: unknown, max = 14): string | number {
  const text = String(value ?? '');
  return text.length > max ? `${text.slice(0, max - 2)}…` : text;
}

function ChartPlaceholder({ height, message }: { height: number; message: string }) {
  return (
    <Box
      sx={{
        height,
        display: 'grid',
        placeItems: 'center',
        bgcolor: '#F8FAFC',
        border: '1px dashed',
        borderColor: 'divider',
        borderRadius: 2,
        px: 2,
      }}
    >
      <Typography variant="body2" color="text.secondary" textAlign="center">
        {message}
      </Typography>
    </Box>
  );
}

/**
 * Reusable backend-fed bar chart. Callers decide how to convert integer cents to
 * display KES; this component never aggregates or invents values.
 */
export function ReportBarChart({
  title,
  hint,
  data,
  series,
  xKey = 'name',
  stacked = false,
  height = 240,
  money = false,
  unavailable = false,
  unavailableMessage = 'Chart data is not available in this response.',
  emptyMessage = 'No records to chart for the selected scope and period.',
  ariaLabel,
  truncate = 14,
}: {
  title: string;
  hint?: string;
  data: Array<Record<string, string | number>>;
  series: ReportChartSeries[];
  xKey?: string;
  stacked?: boolean;
  height?: number;
  money?: boolean;
  unavailable?: boolean;
  unavailableMessage?: string;
  emptyMessage?: string;
  ariaLabel: string;
  truncate?: number;
}) {
  const displayData = data.map((row) => {
    const next = { ...row };
    if (xKey !== 'name' || typeof next.name === 'string') {
      next[xKey] = shortLabel(next[xKey], truncate);
    }
    return next;
  });

  return (
    <Box sx={{ minWidth: 0 }}>
      <Box sx={{ mb: 1 }}>
        <Typography variant="subtitle2" component="h4" sx={{ lineHeight: 1.35 }}>{title}</Typography>
        {hint ? (
          <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 0.25, lineHeight: 1.4 }}>
            {hint}
          </Typography>
        ) : null}
      </Box>
      {unavailable ? (
        <ChartPlaceholder height={height} message={unavailableMessage} />
      ) : data.length === 0 ? (
        <ChartPlaceholder height={height} message={emptyMessage} />
      ) : (
        <Box role="img" aria-label={ariaLabel} sx={{ height }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={displayData} margin={{ top: 8, right: 8, left: money ? -4 : -16, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
              <XAxis dataKey={xKey} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} interval={0} />
              <YAxis
                tick={{ fontSize: 11, fill: '#64748B' }}
                axisLine={false}
                tickLine={false}
                allowDecimals={!money}
                tickFormatter={(value: number) =>
                  money && Math.abs(value) >= 1000 ? `${Math.round(value / 1000)}k` : String(value)}
              />
              <Tooltip
                cursor={{ fill: 'rgba(148, 163, 184, 0.12)' }}
                formatter={(value: unknown) => (money ? `KES ${Number(value).toLocaleString('en-KE')}` : Number(value).toLocaleString('en-KE'))}
                contentStyle={TOOLTIP_STYLE}
              />
              <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />
              {series.map((item) => (
                <Bar
                  key={item.key}
                  dataKey={item.key}
                  name={item.label || item.key}
                  stackId={stacked ? item.stackId || 'stack' : undefined}
                  fill={item.color}
                  radius={stacked ? [0, 0, 0, 0] : [4, 4, 0, 0]}
                  maxBarSize={36}
                />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </Box>
      )}
    </Box>
  );
}

export interface DonutSlice {
  name: string;
  value: number;
  color: string;
}

export function ReportDonut({
  title,
  hint,
  slices,
  height = 210,
  unavailable = false,
  unavailableMessage = 'Chart data is not available in this response.',
  emptyMessage = 'No records to chart for the selected scope and period.',
  ariaLabel,
}: {
  title: string;
  hint?: string;
  slices: DonutSlice[];
  height?: number;
  unavailable?: boolean;
  unavailableMessage?: string;
  emptyMessage?: string;
  ariaLabel: string;
}) {
  const total = slices.reduce((sum, slice) => sum + slice.value, 0);
  const hasData = !unavailable && slices.length > 0 && total > 0;

  return (
    <Box sx={{ minWidth: 0 }}>
      <Box sx={{ mb: 1 }}>
        <Typography variant="subtitle2" component="h4" sx={{ lineHeight: 1.35 }}>{title}</Typography>
        {hint ? (
          <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 0.25, lineHeight: 1.4 }}>
            {hint}
          </Typography>
        ) : null}
      </Box>
      {!hasData ? (
        <ChartPlaceholder height={height} message={unavailable ? unavailableMessage : emptyMessage} />
      ) : (
        <>
          <Box role="img" aria-label={ariaLabel} sx={{ height }}>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={slices}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={54}
                  outerRadius={82}
                  paddingAngle={2}
                  stroke="#FFFFFF"
                  strokeWidth={2}
                >
                  {slices.map((slice) => (
                    <Cell key={slice.name} fill={slice.color} />
                  ))}
                </Pie>
                <Tooltip contentStyle={TOOLTIP_STYLE} />
              </PieChart>
            </ResponsiveContainer>
          </Box>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5, justifyContent: 'center', mt: 0.5 }}>
            {slices.map((slice) => (
              <Box key={slice.name} sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75 }}>
                <Box sx={{ width: 9, height: 9, borderRadius: '50%', bgcolor: slice.color }} aria-hidden="true" />
                <Typography variant="caption" color="text.secondary">
                  {slice.name}{' '}
                  <Box component="span" fontWeight={700} color="text.primary" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                    {slice.value.toLocaleString('en-KE')}
                  </Box>
                </Typography>
              </Box>
            ))}
          </Box>
        </>
      )}
    </Box>
  );
}
