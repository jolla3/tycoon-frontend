'use client';

// Shared presentation primitives for the estate, house and tenant workspace
// hubs. Workspaces only present backend-owned figures and statuses; nothing
// here derives balances, occupancy or arrears.

import type { ReactNode } from 'react';
import { Box, Card, Chip, Stack, Typography, type SxProps, type Theme } from '@mui/material';
import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react';
import type { EstateInsight } from '@/lib/api/estates';
import { statusColors } from '@/theme/theme';

export function WorkspaceCard({
  title,
  description,
  actions,
  children,
  sx,
  id,
}: {
  title?: string;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
  sx?: SxProps<Theme>;
  id?: string;
}) {
  return (
    <Card id={id} sx={{ p: { xs: 1.75, md: 2.25 }, minWidth: 0, ...sx }}>
      {title || actions ? (
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          justifyContent="space-between"
          alignItems={{ sm: 'flex-start' }}
          spacing={1}
          sx={{ mb: description ? 0.5 : 1.5 }}
        >
          {title ? (
            <Typography variant="subtitle1" component="h2" sx={{ letterSpacing: '-0.01em' }}>
              {title}
            </Typography>
          ) : <span />}
          {actions ? <Box sx={{ flexShrink: 0 }}>{actions}</Box> : null}
        </Stack>
      ) : null}
      {description ? (
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1.75, lineHeight: 1.5 }}>
          {description}
        </Typography>
      ) : null}
      {children}
    </Card>
  );
}

const SEVERITY_META: Record<string, { label: string; color: string; icon: typeof Info }> = {
  success: { label: 'On track', color: statusColors.success, icon: CheckCircle2 },
  info: { label: 'Info', color: statusColors.info, icon: Info },
  warning: { label: 'Attention', color: statusColors.warning, icon: AlertTriangle },
  critical: { label: 'Critical', color: statusColors.error, icon: XCircle },
};

export function WorkspaceInsights({ insights }: { insights: EstateInsight[] | undefined }) {
  const rows = Array.isArray(insights) ? insights : null;
  if (rows === null) {
    return (
      <WorkspaceCard title="Operational insights">
        <Typography variant="body2" color="text.secondary">
          Insights were not returned for this workspace. This is not a confirmation that nothing needs attention.
        </Typography>
      </WorkspaceCard>
    );
  }
  return (
    <WorkspaceCard title="Operational insights" description="Deterministic checks from live workspace records.">
      {rows.length === 0 ? (
        <Stack direction="row" spacing={1} alignItems="center">
          <CheckCircle2 size={18} color={statusColors.success} aria-hidden="true" />
          <Typography variant="body2">No follow-ups triggered for this estate.</Typography>
        </Stack>
      ) : (
        <Stack spacing={1.25}>
          {rows.map((insight) => {
            const meta = SEVERITY_META[insight.severity] ?? SEVERITY_META.info!;
            const Icon = meta.icon;
            return (
              <Box
                key={insight.id}
                sx={{
                  display: 'flex',
                  gap: 1.25,
                  alignItems: 'flex-start',
                  p: 1.25,
                  border: '1px solid',
                  borderColor: 'divider',
                  borderLeft: `3px solid ${meta.color}`,
                  borderRadius: 1.5,
                  bgcolor: '#F8FAFC',
                }}
              >
                <Box sx={{ color: meta.color, display: 'flex', pt: 0.25 }} aria-hidden="true">
                  <Icon size={16} />
                </Box>
                <Box sx={{ minWidth: 0, flex: 1 }}>
                  <Stack direction="row" spacing={0.75} alignItems="center" flexWrap="wrap" useFlexGap>
                    <Typography variant="body2" fontWeight={600}>{insight.title}</Typography>
                    <Chip
                      size="small"
                      label={meta.label}
                      variant="outlined"
                      sx={{ color: meta.color, borderColor: `${meta.color}55`, fontWeight: 600 }}
                    />
                  </Stack>
                  <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 0.25, lineHeight: 1.45 }}>
                    {insight.detail}
                  </Typography>
                </Box>
              </Box>
            );
          })}
        </Stack>
      )}
    </WorkspaceCard>
  );
}

const TONE_TO_SEVERITY: Record<string, string> = {
  PAID: 'success',
  CONFIRMED: 'success',
  APPROVED: 'success',
  ACTIVE: 'success',
  occupied: 'success',
  OCCUPIED: 'success',
  PARTIAL: 'warning',
  RECORDED: 'warning',
  PENDING_APPROVAL: 'warning',
  VACANT: 'warning',
  vacant: 'warning',
  UNPAID: 'error',
  REJECTED: 'error',
  REVERSED: 'error',
  MISSING_APPROVED_READING: 'error',
  CRITICAL: 'error',
  INACTIVE: 'default',
  closed: 'default',
  CLOSED: 'default',
};

export function WorkspaceStatusChip({ status, label }: { status: string | null | undefined; label?: string }) {
  const key = status ?? '';
  const tone = TONE_TO_SEVERITY[key] || 'default';
  const color =
    tone === 'success' ? 'success'
      : tone === 'warning' ? 'warning'
        : tone === 'error' ? 'error'
          : 'default';
  return (
    <Chip
      size="small"
      variant="outlined"
      label={label ?? (key ? key.replaceAll('_', ' ').toLowerCase() : 'Unknown')}
      color={color}
      sx={label ? undefined : { textTransform: 'capitalize' }}
    />
  );
}

export function WorkspaceEmpty({ children }: { children: ReactNode }) {
  return (
    <Typography variant="body2" color="text.secondary" sx={{ py: 1 }}>
      {children}
    </Typography>
  );
}
