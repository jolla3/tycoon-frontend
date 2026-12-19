'use client';

import { Box, Card, Skeleton, Stack, Typography } from '@mui/material';
import type { ReactNode } from 'react';
import { statusColors } from '@/theme/theme';
import type { ComparisonDescription } from '@/lib/formatting/comparison';

const TONE_COLORS: Record<ComparisonDescription['tone'], string> = {
  positive: statusColors.success,
  negative: statusColors.error,
  neutral: '#4A5568',
  muted: '#64748B',
};

/**
 * A labelled decision metric. Missing values render as "Not available" (never 0)
 * and comparisons are displayed exactly as supplied by the backend.
 */
export function KpiCard({
  label,
  value,
  note,
  comparison,
  icon,
  loading = false,
  accent = 'primary',
}: {
  label: string;
  value: ReactNode;
  note?: ReactNode;
  comparison?: ComparisonDescription | null;
  icon?: ReactNode;
  loading?: boolean;
  accent?: 'primary' | 'success' | 'warning' | 'error' | 'neutral';
}) {
  const accentColor =
    accent === 'success' ? statusColors.success
      : accent === 'warning' ? statusColors.warning
        : accent === 'error' ? statusColors.error
          : accent === 'neutral' ? '#64748B'
            : '#006494';

  return (
    <Card sx={{ p: 2, height: '100%', display: 'flex', flexDirection: 'column', gap: 0.75, minWidth: 0 }}>
      <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={1}>
        <Typography variant="caption" color="text.secondary" sx={{ lineHeight: 1.4, fontWeight: 500 }}>
          {label}
        </Typography>
        {icon ? (
          <Box
            aria-hidden="true"
            sx={{
              width: 28,
              height: 28,
              borderRadius: 1.5,
              display: 'grid',
              placeItems: 'center',
              bgcolor: `${accentColor}14`,
              color: accentColor,
              flexShrink: 0,
            }}
          >
            {icon}
          </Box>
        ) : null}
      </Stack>
      {loading ? (
        <Skeleton width={110} height={32} />
      ) : (
        <Typography
          component="div"
          sx={{
            fontFamily: '"IBM Plex Mono", monospace',
            fontSize: { xs: '1.125rem', md: '1.25rem' },
            fontWeight: 700,
            letterSpacing: '-0.02em',
            lineHeight: 1.25,
            overflowWrap: 'anywhere',
          }}
        >
          {value}
        </Typography>
      )}
      {note && !loading ? (
        <Typography variant="caption" color="text.secondary" sx={{ lineHeight: 1.4 }}>
          {note}
        </Typography>
      ) : null}
      {comparison && !loading ? (
        <Box sx={{ pt: 0.25 }}>
          <Typography
            variant="caption"
            component="span"
            sx={{ color: TONE_COLORS[comparison.tone], fontWeight: 600, display: 'block', lineHeight: 1.4 }}
            title={comparison.reason}
          >
            {comparison.text}
          </Typography>
          <Typography variant="caption" color="text.secondary" component="span" sx={{ display: 'block', lineHeight: 1.35 }}>
            {comparison.caption}
          </Typography>
        </Box>
      ) : null}
    </Card>
  );
}
