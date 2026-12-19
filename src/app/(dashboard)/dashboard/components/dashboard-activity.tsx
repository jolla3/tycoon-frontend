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
import { ArrowRight, Banknote, LogIn, LogOut } from 'lucide-react';
import type { RecentActivityItem } from '@/lib/api/reports';
import { formatCents } from '@/lib/formatting/currency';
import { dateFormat } from '@/lib/dates/period';
import { statusColors } from '@/theme/theme';
import { ReportEmpty } from '@/features/reports/report-ui';

export function DashboardActivity({ activity }: { activity: RecentActivityItem[] | undefined }) {
  const rows = Array.isArray(activity) ? activity : null;

  return (
    <Card sx={{ p: { xs: 1.75, md: 2.25 }, minWidth: 0 }}>
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        justifyContent="space-between"
        alignItems={{ sm: 'flex-end' }}
        spacing={1}
        sx={{ mb: 1.5 }}
      >
        <Box>
          <Typography variant="subtitle1" component="h2">Recent activity</Typography>
          <Typography variant="caption" color="text.secondary">
            Latest confirmed payments and tenancy movements in the selected estate scope.
          </Typography>
        </Box>
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
          <Button component={Link} href="/payments" size="small" variant="outlined" endIcon={<ArrowRight size={14} aria-hidden="true" />}>
            Money In
          </Button>
          <Button component={Link} href="/reports#financial" size="small" variant="outlined">
            Financial report
          </Button>
        </Stack>
      </Stack>

      {rows === null ? (
        <ReportEmpty
          title="Recent activity unavailable"
          description="The reporting response did not include recent activity. This is not a confirmation that no payments or movements occurred."
        />
      ) : rows.length === 0 ? (
        <ReportEmpty
          title="No recent activity recorded"
          description="No confirmed payments or tenancy movements were recorded for the selected period and estate scope."
        />
      ) : (
        <TableContainer>
          <Table size="small" aria-label="Recent payments and tenancy movements">
            <TableHead>
              <TableRow>
                <TableCell>When</TableCell>
                <TableCell>Activity</TableCell>
                <TableCell>Tenant / house</TableCell>
                <TableCell>Reference</TableCell>
                <TableCell align="right">Amount</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.map((item) => {
                const isPayment = item.kind === 'PAYMENT';
                const Icon = isPayment ? Banknote : item.kind === 'MOVE_IN' ? LogIn : LogOut;
                const color = isPayment
                  ? statusColors.success
                  : item.kind === 'MOVE_IN'
                    ? statusColors.info
                    : statusColors.warning;
                return (
                  <TableRow key={item.id}>
                    <TableCell sx={{ whiteSpace: 'nowrap' }}>
                      {item.occurredAt ? dateFormat(item.occurredAt, 'DD MMM YYYY') : '—'}
                    </TableCell>
                    <TableCell>
                      <Stack direction="row" spacing={0.75} alignItems="center">
                        <Box sx={{ color, display: 'flex' }} aria-hidden="true">
                          <Icon size={15} />
                        </Box>
                        <Typography variant="body2" fontWeight={600}>{item.label}</Typography>
                      </Stack>
                    </TableCell>
                    <TableCell>
                      <Typography variant="body2">{item.tenantName || '—'}</Typography>
                      <Typography variant="caption" color="text.secondary">
                        {[item.houseNumber ? `House ${item.houseNumber}` : null, item.estateName].filter(Boolean).join(' · ') || '—'}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>
                        {item.reference || item.tenderMethod || '—'}
                      </Typography>
                    </TableCell>
                    <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                      {isPayment && typeof item.amountCents === 'number' ? formatCents(item.amountCents) : '—'}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </TableContainer>
      )}
    </Card>
  );
}
