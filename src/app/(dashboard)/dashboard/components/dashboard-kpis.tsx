'use client';

import { Box, Card, Stack, Typography } from '@mui/material';
import {
  AlertCircle,
  Banknote,
  Building2,
  ClipboardList,
  Percent,
  PieChart,
  Users,
  Wallet,
} from 'lucide-react';
import { KpiCard } from '@/components/data-display/kpi-card';
import type { PortfolioDashboard } from '@/lib/api/reports';
import { formatCents, formatMaybeCents, formatMaybeNumber, UNAVAILABLE } from '@/lib/formatting/currency';
import { describeAmountComparison, describeRateComparison } from '@/lib/formatting/comparison';
import { statusColors } from '@/theme/theme';

const GRID_SX = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
  gap: 2,
} as const;

function noteFromParts(parts: Array<string | null | undefined>): string {
  return parts.filter(Boolean).join(' · ');
}

export function DashboardKpis({ data }: { data: PortfolioDashboard }) {
  const rent = data.rent;
  const portfolio = data.portfolio;
  const status = data.status;
  const comparisons = data.comparisons;

  const openPeriodCents =
    typeof rent?.openPeriodBalanceCents === 'number' ? rent.openPeriodBalanceCents : rent?.outstandingCents;
  const collectionRateText =
    typeof rent?.collectionRatePercent === 'number' ? `${rent.collectionRatePercent}%` : UNAVAILABLE;
  const occupancyRateText =
    typeof portfolio?.occupancyRatePercent === 'number' ? `${portfolio.occupancyRatePercent}%` : UNAVAILABLE;

  const occupiedValue = portfolio?.occupiedHouses ?? data.houses?.occupied;
  const vacantValue = portfolio?.vacantHouses ?? data.houses?.vacant;
  const houseCount = portfolio?.houseCount ?? data.houses?.total;
  const occupancyNote = noteFromParts([
    typeof occupiedValue === 'number' ? `${formatMaybeNumber(occupiedValue)} occupied` : null,
    typeof vacantValue === 'number' ? `${formatMaybeNumber(vacantValue)} vacant` : null,
    typeof houseCount === 'number' ? `of ${formatMaybeNumber(houseCount)} active houses` : null,
  ]) || UNAVAILABLE;

  const statusComplete =
    typeof status?.paid === 'number' && typeof status?.partial === 'number' && typeof status?.unpaid === 'number';
  const statusText = statusComplete
    ? `${status.paid} paid · ${status.partial} partial · ${status.unpaid} unpaid`
    : UNAVAILABLE;

  const arrearsNoteParts: string[] = [];
  if (typeof rent?.openChargeCount === 'number') {
    arrearsNoteParts.push(`${formatMaybeNumber(rent.openChargeCount)} open charge${rent.openChargeCount === 1 ? '' : 's'}`);
  }
  if (typeof rent?.overdueOpenBalanceCents === 'number') {
    arrearsNoteParts.push(
      rent.overdueOpenBalanceCents > 0
        ? `${formatCents(rent.overdueOpenBalanceCents)} overdue`
        : 'No overdue charge balance'
    );
  }
  arrearsNoteParts.push('Charge-level; not net of tenant credit');

  const statusLegend: Array<{ label: string; value: number; color: string }> = [
    { label: 'Paid', value: status?.paid, color: statusColors.success },
    { label: 'Partial', value: status?.partial, color: statusColors.warning },
    { label: 'Unpaid', value: status?.unpaid, color: statusColors.error },
  ].flatMap((item) => (typeof item.value === 'number' ? [{ label: item.label, value: item.value, color: item.color as string }] : []));

  return (
    <Stack spacing={2}>
      <Box sx={GRID_SX}>
        <KpiCard
          label="Billed — selected period"
          value={formatMaybeCents(rent?.expectedCents)}
          note="Net rent and utility charges due in the selected month"
          icon={<Banknote size={16} />}
          comparison={describeAmountComparison(comparisons?.billedCents)}
        />
        <KpiCard
          label="Collected — selected period"
          value={formatMaybeCents(rent?.collectedCents)}
          note="Payments and credits applied to selected-period charges"
          icon={<Wallet size={16} />}
          accent="success"
          comparison={describeAmountComparison(comparisons?.collectedCents)}
        />
        <KpiCard
          label="Open charges — selected period"
          value={formatMaybeCents(openPeriodCents)}
          note="Positive charge balances for the selected month"
          icon={<AlertCircle size={16} />}
          accent="warning"
          comparison={describeAmountComparison(comparisons?.openPeriodBalanceCents)}
        />
        <KpiCard
          label="Collection rate"
          value={collectionRateText}
          note="Collected ÷ billed (backend-calculated)"
          icon={<Percent size={16} />}
          accent="primary"
          comparison={describeRateComparison(comparisons?.collectionRate)}
        />
      </Box>

      <Box sx={GRID_SX}>
        <KpiCard
          label="Total open arrears"
          value={formatMaybeCents(rent?.totalOpenBalanceCents)}
          note={arrearsNoteParts.join(' · ')}
          icon={<ClipboardList size={16} />}
          accent="error"
          comparison={describeAmountComparison(comparisons?.totalArrearsCents)}
        />
        <KpiCard
          label="Occupancy"
          value={occupancyRateText}
          note={occupancyNote}
          icon={<Building2 size={16} />}
          accent="primary"
          comparison={describeRateComparison(comparisons?.occupancyRate)}
        />
        <KpiCard
          label="Active tenants"
          value={formatMaybeNumber(portfolio?.tenantCount)}
          note={`${formatMaybeNumber(portfolio?.estateCount)} estate(s) · ${formatMaybeNumber(portfolio?.houseTypeCount)} house type(s)`}
          icon={<Users size={16} />}
          accent="neutral"
        />
        <KpiCard
          label="Charge status counts"
          value={statusText}
          note="Charges in the selected period by payment state"
          icon={<PieChart size={16} />}
          accent="neutral"
        />
      </Box>

      {statusLegend.length > 0 ? (
        <Card sx={{ px: 2, py: 1.5 }}>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} justifyContent="space-between" alignItems={{ sm: 'center' }}>
            <Stack direction="row" spacing={2} flexWrap="wrap" useFlexGap>
              {statusLegend.map((item) => (
                <Stack key={item.label} direction="row" spacing={0.75} alignItems="center">
                  <Box sx={{ width: 9, height: 9, borderRadius: '50%', bgcolor: item.color }} aria-hidden="true" />
                  <Typography variant="caption" color="text.secondary">
                    {item.label}{' '}
                    <Box component="span" sx={{ color: 'text.primary', fontWeight: 700 }}>{formatMaybeNumber(item.value)}</Box>
                  </Typography>
                </Stack>
              ))}
            </Stack>
            <Typography variant="caption" color="text.secondary">
              {typeof portfolio?.unclassifiedHouses === 'number'
                ? `${formatMaybeNumber(portfolio.unclassifiedHouses)} unclassified house(s) · `
                : ''}
              {typeof portfolio?.houseTypeCount === 'number' ? `${formatMaybeNumber(portfolio.houseTypeCount)} house type(s)` : UNAVAILABLE}
            </Typography>
          </Stack>
        </Card>
      ) : null}
    </Stack>
  );
}
