'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { Box, Button, Card, Chip, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { FileBarChart, Home, Landmark, Plus, Users } from 'lucide-react';
import { PeriodSelector } from '@/components/ui/period-selector';
import { usePeriod } from '@/features/dashboard/period-context';
import { useCapabilities } from '@/features/capabilities/capability-context';
import { permissions } from '@/lib/permissions/permissions';
import { dateFormat } from '@/lib/dates/period';
import { surfaces } from '@/theme/theme';
import type { CurrentUser, Estate } from '@/types/api';

export function DashboardHero({
  user,
  estates,
  estateId,
  onEstateChange,
  generatedAt,
}: {
  user?: CurrentUser | null;
  estates: Estate[];
  estateId: string | null;
  onEstateChange: (estateId: string | null) => void;
  generatedAt?: string | null;
}) {
  const { period } = usePeriod();
  const { canUseProduct } = useCapabilities();
  const role = user?.role;
  const firstName = user?.name?.trim().split(/\s+/)[0] || 'there';
  const selectedEstate = estateId ? estates.find((e) => String(e._id) === estateId) : null;
  const scopeLabel = selectedEstate
    ? selectedEstate.name
    : estates.length > 0
      ? `All accessible estates (${estates.length})`
      : 'All accessible estates';

  const canRecordPayment = Boolean(role && permissions.canManageHouses(role));
  const quickActions: Array<{ label: string; href: string; icon: ReactNode; primary?: boolean }> = [
    ...(canRecordPayment
      ? [{ label: 'Record payment', href: '/payments', icon: <Plus size={15} aria-hidden="true" />, primary: true }]
      : []),
    { label: 'Open reports', href: '/reports', icon: <FileBarChart size={15} aria-hidden="true" /> },
  ];
  if (role && permissions.canManageTenants(role)) {
    quickActions.push({ label: 'Manage tenants', href: '/tenants', icon: <Users size={15} aria-hidden="true" /> });
  }
  if (role && permissions.canManageHouses(role)) {
    quickActions.push({ label: 'Manage houses', href: '/houses', icon: <Home size={15} aria-hidden="true" /> });
  }
  if (role && permissions.canManageBanking(role) && canUseProduct('BANKING')) {
    quickActions.push({ label: 'Banking operations', href: '/banking', icon: <Landmark size={15} aria-hidden="true" /> });
  }

  return (
    <Card sx={{ p: { xs: 2, md: 2.5 }, mb: 2, background: surfaces.dataSurface }}>
      <Stack direction={{ xs: 'column', lg: 'row' }} justifyContent="space-between" spacing={2}>
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="overline" color="primary.main" sx={{ fontWeight: 700, letterSpacing: '0.08em', lineHeight: 1.2 }}>
            Executive overview
          </Typography>
          <Typography variant="h5" component="h1" sx={{ mt: 0.25, fontSize: { xs: '1.375rem', md: '1.5rem' }, letterSpacing: '-0.015em' }}>
            Welcome back, {firstName}
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, maxWidth: 680, lineHeight: 1.55 }}>
            Monitor collections, occupancy and operational follow-ups across your property portfolio.
            Figures come from the authoritative reporting service for the selected estate scope and month.
          </Typography>
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ mt: 1.5 }}>
            <Chip size="small" label={`Scope: ${scopeLabel}`} variant="outlined" />
            <Chip size="small" label={`Period: ${period.label}`} variant="outlined" />
            <Chip
              size="small"
              label={generatedAt ? `Last updated ${dateFormat(generatedAt, 'DD MMM YYYY, HH:mm')}` : 'Last updated not available'}
              variant="outlined"
            />
          </Stack>
        </Box>

        <Stack spacing={1.5} alignItems={{ xs: 'flex-start', lg: 'flex-end' }}>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.25} alignItems={{ sm: 'flex-start' }}>
            <TextField
              select
              size="small"
              label="Estate scope"
              value={estateId ?? ''}
              onChange={(event) => onEstateChange(event.target.value ? String(event.target.value) : null)}
              sx={{ minWidth: 210, bgcolor: 'background.paper' }}
              SelectProps={{ MenuProps: { PaperProps: { sx: { maxHeight: 320 } } } }}
            >
              <MenuItem value="">All accessible estates</MenuItem>
              {estates.map((estate) => (
                <MenuItem key={String(estate._id)} value={String(estate._id)}>
                  {estate.name}
                </MenuItem>
              ))}
            </TextField>
            <Box sx={{ bgcolor: 'background.paper', borderRadius: 1.5 }}>
              <PeriodSelector />
            </Box>
          </Stack>
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap justifyContent={{ lg: 'flex-end' }}>
            {quickActions.map((action) => (
              <Button
                key={action.label}
                component={Link}
                href={action.href}
                size="small"
                variant={action.primary ? 'contained' : 'outlined'}
                startIcon={action.icon}
              >
                {action.label}
              </Button>
            ))}
          </Stack>
        </Stack>
      </Stack>
    </Card>
  );
}
