'use client';

import Link from 'next/link';
import { Alert, Box, Button, Card, Chip, Skeleton, Stack, Typography } from '@mui/material';
import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  Building2,
  CheckCircle2,
  ClipboardList,
  Info,
  Percent,
  PieChart,
  Wallet,
} from 'lucide-react';
import type { ManagementReport } from '@/lib/api/reports';
import type { SubscriptionProduct } from '@/lib/api/subscription';
import { KpiCard } from '@/components/data-display/kpi-card';
import { formatMaybeCents, formatMaybeNumber, UNAVAILABLE } from '@/lib/formatting/currency';
import { describeAmountComparison, describeRateComparison } from '@/lib/formatting/comparison';
import { ApiError } from '@/lib/api/client';
import { statusColors } from '@/theme/theme';
import { ReportCard, ReportStat, ReportStatGrid } from '@/features/reports/report-ui';
import { ReportBarChart, ReportDonut, type DonutSlice } from '@/features/reports/report-charts';
import type { ReportTabId, UtilityConsumptionSection } from '@/features/reports/reports-v2';

function reportErrorText(error: unknown): string {
  return error instanceof ApiError ? error.message : 'The management report could not be loaded.';
}

function InsightList({
  insights,
  canUseProduct,
}: {
  insights: ManagementReport['insights'];
  canUseProduct: (product: SubscriptionProduct) => boolean;
}) {
  if (!Array.isArray(insights)) {
    return (
      <Alert severity="warning" role="status">
        Operational insights were not included in this report response. This is not confirmation that there are no follow-ups.
      </Alert>
    );
  }
  const visible = insights.filter((insight) => !insight.requiresProduct || canUseProduct(insight.requiresProduct as SubscriptionProduct));
  if (visible.length === 0) {
    return (
      <Card sx={{ p: 2 }}>
        <Stack direction="row" spacing={1.25} alignItems="center">
          <CheckCircle2 size={20} color={statusColors.success} aria-hidden="true" />
          <Box>
            <Typography variant="body2" fontWeight={600}>No operational follow-ups triggered</Typography>
            <Typography variant="caption" color="text.secondary">
              All deterministic checks returned zero for this scope and period.
            </Typography>
          </Box>
        </Stack>
      </Card>
    );
  }
  const severityStyle: Record<string, { label: string; color: string }> = {
    critical: { label: 'Critical', color: statusColors.error },
    warning: { label: 'Warning', color: statusColors.warning },
    info: { label: 'Info', color: statusColors.info },
  };
  return (
    <Box role="list" sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(270px, 1fr))', gap: 2 }}>
      {visible.map((insight) => {
        const style = severityStyle[insight.severity] || { label: insight.severity || 'Notice', color: statusColors.info };
        return (
          <Card
            key={insight.id}
            role="listitem"
            sx={{
              p: 2,
              display: 'flex',
              flexDirection: 'column',
              gap: 1,
              borderLeft: '3px solid',
              borderLeftColor: style.color,
            }}
          >
            <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={1}>
              <Stack direction="row" spacing={1} alignItems="center" sx={{ minWidth: 0 }}>
                <Box sx={{ color: style.color, display: 'flex', flexShrink: 0 }} aria-hidden="true">
                  {insight.severity === 'info' ? <Info size={17} /> : <AlertTriangle size={17} />}
                </Box>
                <Typography variant="subtitle2" component="h3" sx={{ lineHeight: 1.35 }}>{insight.title}</Typography>
              </Stack>
              <Chip size="small" label={style.label} sx={{ color: style.color, bgcolor: `${style.color}12`, fontWeight: 600 }} />
            </Stack>
            <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.5 }}>{insight.description}</Typography>
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
              <Chip
                size="small"
                variant="outlined"
                label={`${formatMaybeNumber(insight.count)} ${insight.countLabel || ''}`.trim()}
              />
              {typeof insight.amountCents === 'number' ? (
                <Chip size="small" variant="outlined" label={formatMaybeCents(insight.amountCents)} />
              ) : null}
              {typeof insight.secondaryCount === 'number' ? (
                <Chip
                  size="small"
                  variant="outlined"
                  label={`${formatMaybeNumber(insight.secondaryCount)} ${insight.secondaryCountLabel || ''}`.trim()}
                />
              ) : null}
            </Stack>
            <Typography variant="caption" color="text.secondary" component="p" sx={{ lineHeight: 1.45 }}>
              Why this appears: {insight.reason || UNAVAILABLE} · Source: {insight.source || UNAVAILABLE}
            </Typography>
            <Box sx={{ mt: 'auto', pt: 0.5 }}>
              <Button
                component={Link}
                href={insight.href || '/reports'}
                size="small"
                variant="outlined"
                endIcon={<ArrowRight size={14} aria-hidden="true" />}
              >
                {insight.actionLabel || 'Open workflow'}
              </Button>
            </Box>
          </Card>
        );
      })}
    </Box>
  );
}

export function OverviewTab({
  data,
  loading,
  error,
  canUseProduct,
  utilitySectionsData,
  onNavigate,
}: {
  data?: ManagementReport;
  loading: boolean;
  error: unknown;
  canUseProduct: (product: SubscriptionProduct) => boolean;
  utilitySectionsData: UtilityConsumptionSection[];
  onNavigate: (tab: ReportTabId) => void;
}) {
  if (loading && !data) {
    return (
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', lg: 'repeat(4, 1fr)' }, gap: 2 }}>
        {Array.from({ length: 8 }).map((_, i) => (
          <Card key={i} sx={{ p: 2 }}><Skeleton height={76} /></Card>
        ))}
      </Box>
    );
  }
  if (error && !data) {
    return (
      <Alert severity="error" role="alert">
        {reportErrorText(error)} Figures are hidden rather than guessed.
      </Alert>
    );
  }
  if (!data) {
    return <Alert severity="warning">The management report is not available for this period and scope.</Alert>;
  }

  const rent = data.rent;
  const portfolio = data.portfolio;
  const comparisons = data.comparisons;
  const openPeriodCents =
    typeof rent?.openPeriodBalanceCents === 'number' ? rent.openPeriodBalanceCents : rent?.outstandingCents;
  const collectionRate = typeof rent?.collectionRatePercent === 'number' ? `${rent.collectionRatePercent}%` : UNAVAILABLE;
  const occupancyRate =
    typeof portfolio?.occupancyRatePercent === 'number' ? `${portfolio.occupancyRatePercent}%` : UNAVAILABLE;

  const trendPoints = Array.isArray(data.trend)
    ? data.trend.filter((p) => typeof p.billedCents === 'number' && typeof p.collectedCents === 'number')
    : null;
  const trendData = trendPoints?.map((p) => ({
    period: p.period,
    Billed: Math.round(p.billedCents / 100),
    Collected: Math.round(p.collectedCents / 100),
  })) ?? [];

  const status = data.status;
  const statusSlices: DonutSlice[] = [
    { name: 'Paid', value: status?.paid, color: statusColors.success },
    { name: 'Partial', value: status?.partial, color: statusColors.warning },
    { name: 'Unpaid', value: status?.unpaid, color: statusColors.error },
  ].flatMap((slice) => (typeof slice.value === 'number' ? [{ name: slice.name, value: slice.value, color: slice.color as string }] : []));

  return (
    <Stack spacing={3}>
      <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 2 }}>
        <KpiCard
          label="Billed — selected period"
          value={formatMaybeCents(rent?.expectedCents)}
          note="Net charges due in this calendar month"
          icon={<Banknote size={16} />}
          comparison={describeAmountComparison(comparisons?.billedCents)}
        />
        <KpiCard
          label="Collected — selected period"
          value={formatMaybeCents(rent?.collectedCents)}
          note="Applied to charges belonging to this month"
          icon={<Wallet size={16} />}
          accent="success"
          comparison={describeAmountComparison(comparisons?.collectedCents)}
        />
        <KpiCard
          label="Open charges — selected period"
          value={formatMaybeCents(openPeriodCents)}
          note="Positive balances on this month's charges"
          icon={<AlertTriangle size={16} />}
          accent="warning"
          comparison={describeAmountComparison(comparisons?.openPeriodBalanceCents)}
        />
        <KpiCard
          label="Collection rate"
          value={collectionRate}
          note="Collected ÷ billed (backend-calculated)"
          icon={<Percent size={16} />}
          comparison={describeRateComparison(comparisons?.collectionRate)}
        />
        <KpiCard
          label="Total open arrears"
          value={formatMaybeCents(rent?.totalOpenBalanceCents)}
          note="All UNPAID/PARTIAL charges; not net of tenant credit"
          icon={<ClipboardList size={16} />}
          accent="error"
          comparison={describeAmountComparison(comparisons?.totalArrearsCents)}
        />
        <KpiCard
          label="Occupancy"
          value={occupancyRate}
          note="Current active houses snapshot"
          icon={<Building2 size={16} />}
          comparison={describeRateComparison(comparisons?.occupancyRate)}
        />
      </Box>

      <ReportCard
        title="Portfolio scope"
        description={`Period ${data.period ?? '—'} · estate scope: ${data.scope?.visibility === 'CLIENT_WIDE' ? 'all accessible estates' : data.scope?.visibility === 'ESTATE_RESTRICTED' ? 'assigned estates' : 'selected estate'} (${formatMaybeNumber(portfolio?.estateCount)} estate(s)).`}
        source={`Generated by the reporting backend${data.generatedAt ? ` at ${data.generatedAt}` : ''}.`}
      >
        <ReportStatGrid>
          <ReportStat label="Active houses" value={formatMaybeNumber(portfolio?.houseCount)} />
          <ReportStat label="Occupied" value={formatMaybeNumber(portfolio?.occupiedHouses)} />
          <ReportStat label="Vacant" value={formatMaybeNumber(portfolio?.vacantHouses)} />
          <ReportStat label="Active tenants" value={formatMaybeNumber(portfolio?.tenantCount)} />
          <ReportStat label="House types" value={formatMaybeNumber(portfolio?.houseTypeCount)} />
          <ReportStat
            label="Unclassified houses"
            value={formatMaybeNumber(portfolio?.unclassifiedHouses)}
            tone={(portfolio?.unclassifiedHouses ?? 0) > 0 ? 'warning' : 'default'}
          />
        </ReportStatGrid>
      </ReportCard>

      <Stack spacing={1.5}>
        <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'flex-end' }} spacing={1}>
          <Box>
            <Typography variant="subtitle1" component="h2">Needs attention</Typography>
            <Typography variant="caption" color="text.secondary">
              Deterministic backend checks over live records for this estate scope and month — not AI guesses.
            </Typography>
          </Box>
          <Button size="small" variant="outlined" onClick={() => onNavigate('exports')} endIcon={<ArrowRight size={14} aria-hidden="true" />}>
            Metric definitions
          </Button>
        </Stack>
        <InsightList insights={data.insights} canUseProduct={canUseProduct} />
      </Stack>

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: 'minmax(0, 2fr) minmax(260px, 1fr)' }, gap: 2 }}>
        <Card sx={{ p: 2, minWidth: 0 }}>
          <ReportBarChart
            title="Billed vs collected — last 6 periods (KES)"
            hint="Backend trend series via /reports/dashboard. Missing points are not plotted as zero."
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
        <Card sx={{ p: 2, minWidth: 0 }}>
          <ReportDonut
            title="Charge status"
            hint={`Selected period ${data.period ?? '—'}`}
            slices={statusSlices}
            unavailable={!status}
            unavailableMessage="Charge status counts are not available."
            emptyMessage="No charges recorded for this period."
            ariaLabel="Donut chart of paid, partial and unpaid charge counts"
          />
          {status ? (
            <Box sx={{ mt: 1 }}>
              <Button component={Link} href="/reports#arrears" size="small" variant="outlined">
                Open rent &amp; arrears
              </Button>
            </Box>
          ) : null}
        </Card>
      </Box>

      {utilitySectionsData.some((section) => section.available) ? (
        <Card sx={{ p: 2 }}>
          <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} spacing={1}>
            <Box>
              <Typography variant="subtitle2" component="h3">Utility readiness</Typography>
              <Typography variant="caption" color="text.secondary">
                Water and electricity are reported separately in their own units; never summed together.
              </Typography>
            </Box>
            <Button component={Link} href="/reports#utilities" size="small" variant="outlined">Open utilities</Button>
          </Stack>
          <Box sx={{ mt: 1.5 }}>
            <ReportStatGrid>
              {utilitySectionsData.map((section) => (
                <ReportStat
                  key={section.utilityType}
                  label={section.utilityType === 'WATER' ? 'Water consumption (m³)' : 'Electricity consumption (kWh)'}
                  value={section.available ? `${section.consumptionText} ${section.unit}` : UNAVAILABLE}
                  tone={section.available ? 'default' : 'warning'}
                />
              ))}
            </ReportStatGrid>
          </Box>
        </Card>
      ) : null}
    </Stack>
  );
}
