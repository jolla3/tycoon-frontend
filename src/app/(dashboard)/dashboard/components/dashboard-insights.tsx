'use client';

import Link from 'next/link';
import { Box, Button, Card, Chip, Stack, Typography } from '@mui/material';
import { AlertTriangle, ArrowRight, CheckCircle2, Info } from 'lucide-react';
import type { DashboardInsight } from '@/lib/api/reports';
import type { SubscriptionProduct } from '@/lib/api/subscription';
import { formatCents, formatMaybeNumber, UNAVAILABLE } from '@/lib/formatting/currency';
import { statusColors } from '@/theme/theme';

const SEVERITY_STYLE: Record<string, { label: string; color: string }> = {
  critical: { label: 'Critical', color: statusColors.error },
  warning: { label: 'Warning', color: statusColors.warning },
  info: { label: 'Info', color: statusColors.info },
};

function InsightCard({ insight }: { insight: DashboardInsight }) {
  const style = SEVERITY_STYLE[insight.severity] || { label: insight.severity || 'Notice', color: statusColors.info };
  const Icon = insight.severity === 'info' ? Info : AlertTriangle;
  const secondary = typeof insight.secondaryCount === 'number' ? insight.secondaryCount : null;

  return (
    <Card
      component="article"
      sx={{
        p: 2,
        height: '100%',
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
            <Icon size={17} />
          </Box>
          <Typography variant="subtitle2" component="h3" sx={{ lineHeight: 1.35 }}>
            {insight.title}
          </Typography>
        </Stack>
        <Chip
          size="small"
          label={style.label}
          sx={{ color: style.color, bgcolor: `${style.color}12`, fontWeight: 600, flexShrink: 0 }}
        />
      </Stack>

      <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.5 }}>
        {insight.description}
      </Typography>

      <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
        <Box sx={{ px: 1.25, py: 0.5, borderRadius: 1.5, bgcolor: '#F8FAFC', border: '1px solid', borderColor: 'divider' }}>
          <Typography variant="caption" color="text.secondary">Count </Typography>
          <Typography component="span" variant="caption" fontWeight={700} sx={{ fontVariantNumeric: 'tabular-nums' }}>
            {formatMaybeNumber(insight.count)} {insight.countLabel || ''}
          </Typography>
        </Box>
        {secondary != null ? (
          <Box sx={{ px: 1.25, py: 0.5, borderRadius: 1.5, bgcolor: '#F8FAFC', border: '1px solid', borderColor: 'divider' }}>
            <Typography component="span" variant="caption" fontWeight={700} sx={{ fontVariantNumeric: 'tabular-nums' }}>
              {formatMaybeNumber(secondary)}
            </Typography>
            <Typography component="span" variant="caption" color="text.secondary"> {insight.secondaryCountLabel || ''}</Typography>
          </Box>
        ) : null}
        {typeof insight.amountCents === 'number' ? (
          <Box sx={{ px: 1.25, py: 0.5, borderRadius: 1.5, bgcolor: '#F8FAFC', border: '1px solid', borderColor: 'divider' }}>
            <Typography variant="caption" color="text.secondary">Amount </Typography>
            <Typography component="span" variant="caption" fontWeight={700} sx={{ fontVariantNumeric: 'tabular-nums' }}>
              {formatCents(insight.amountCents)}
            </Typography>
          </Box>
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
}

export function DashboardInsights({
  insights,
  canUseProduct,
}: {
  insights: DashboardInsight[] | undefined;
  canUseProduct: (product: SubscriptionProduct) => boolean;
}) {
  const visible = Array.isArray(insights)
    ? insights.filter((insight) => {
        if (!insight.requiresProduct) return true;
        return canUseProduct(insight.requiresProduct as SubscriptionProduct);
      })
    : undefined;

  return (
    <Stack spacing={1.5}>
      <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'flex-end' }} spacing={0.5}>
        <Box>
          <Typography variant="subtitle1" component="h2">Needs attention</Typography>
          <Typography variant="caption" color="text.secondary">
            Deterministic checks against live records for this estate scope and month — not AI guesses.
          </Typography>
        </Box>
        {visible ? (
          <Chip size="small" label={`${visible.length} item${visible.length === 1 ? '' : 's'}`} variant="outlined" />
        ) : null}
      </Stack>

      {visible === undefined ? (
        <Card sx={{ px: 2, py: 2.5 }}>
          <Typography variant="body2" fontWeight={600}>Operational insights unavailable</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            The reporting response did not include the insights feed. This is not a confirmation that operations are clear.
          </Typography>
        </Card>
      ) : visible.length === 0 ? (
        <Card sx={{ px: 2, py: 2.5 }}>
          <Stack direction="row" spacing={1.25} alignItems="center">
            <CheckCircle2 size={20} color={statusColors.success} aria-hidden="true" />
            <Box>
              <Typography variant="body2" fontWeight={600}>No operational follow-ups triggered</Typography>
              <Typography variant="caption" color="text.secondary">
                All deterministic checks returned zero for this estate scope and month.
              </Typography>
            </Box>
          </Stack>
        </Card>
      ) : (
        <Grid2>
          {visible.map((insight) => (
            <InsightCard key={insight.id} insight={insight} />
          ))}
        </Grid2>
      )}
    </Stack>
  );
}

function Grid2({ children }: { children: React.ReactNode }) {
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: 2 }}>
      {children}
    </Box>
  );
}
