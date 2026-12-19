'use client';

import type { ReactNode } from 'react';
import { Box, Button, Card, Divider, Stack, Typography, type SxProps, type Theme } from '@mui/material';
import { FileSpreadsheet, Info } from 'lucide-react';

/** Shared report surface with consistent heading, source note and actions. */
export function ReportCard({
  title,
  description,
  source,
  actions,
  children,
  id,
  sx,
}: {
  title?: string;
  description?: string;
  source?: string;
  actions?: ReactNode;
  children: ReactNode;
  id?: string;
  sx?: SxProps<Theme>;
}) {
  return (
    <Card id={id} sx={{ p: { xs: 1.75, md: 2.25 }, minWidth: 0, ...sx }}>
      {(title || actions) ? (
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          justifyContent="space-between"
          alignItems={{ sm: 'flex-start' }}
          spacing={1}
          sx={{ mb: description || source ? 0.5 : 1.5 }}
        >
          {title ? (
            <Typography variant="subtitle1" component="h3" sx={{ letterSpacing: '-0.01em' }}>
              {title}
            </Typography>
          ) : <span />}
          {actions ? <Box sx={{ flexShrink: 0 }}>{actions}</Box> : null}
        </Stack>
      ) : null}
      {description ? (
        <Typography variant="body2" color="text.secondary" sx={{ mb: source ? 0.25 : 1.5, lineHeight: 1.5 }}>
          {description}
        </Typography>
      ) : null}
      {source ? (
        <Typography variant="caption" color="text.secondary" component="p" sx={{ mb: 1.75, lineHeight: 1.45 }}>
          {source}
        </Typography>
      ) : null}
      {children}
    </Card>
  );
}

export function ReportStatGrid({ children }: { children: ReactNode }) {
  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(132px, 1fr))',
        gap: 1.5,
      }}
    >
      {children}
    </Box>
  );
}

export function ReportStat({
  label,
  value,
  hint,
  tone = 'default',
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  tone?: 'default' | 'success' | 'warning' | 'error';
}) {
  const color =
    tone === 'success' ? 'success.main'
      : tone === 'warning' ? 'warning.main'
        : tone === 'error' ? 'error.main'
          : 'text.primary';
  return (
    <Box
      sx={{
        px: 1.5,
        py: 1.25,
        border: '1px solid',
        borderColor: 'divider',
        borderRadius: 2,
        bgcolor: '#F8FAFC',
        minWidth: 0,
      }}
    >
      <Typography variant="caption" color="text.secondary" component="div" sx={{ lineHeight: 1.35 }}>
        {label}
      </Typography>
      <Typography
        component="div"
        sx={{
          mt: 0.25,
          fontWeight: 700,
          color,
          fontVariantNumeric: 'tabular-nums',
          overflowWrap: 'anywhere',
        }}
      >
        {value}
      </Typography>
      {hint ? (
        <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 0.25, lineHeight: 1.35 }}>
          {hint}
        </Typography>
      ) : null}
    </Box>
  );
}

export function SourceNote({ children }: { children: ReactNode }) {
  return (
    <Typography variant="caption" color="text.secondary" component="p" sx={{ lineHeight: 1.5 }}>
      {children}
    </Typography>
  );
}

export function ReportEmpty({ title, description }: { title: string; description?: string }) {
  return (
    <Box
      sx={{
        border: '1px dashed',
        borderColor: 'divider',
        borderRadius: 2,
        px: 2,
        py: 3,
        textAlign: 'center',
        bgcolor: '#F8FAFC',
      }}
    >
      <Typography variant="body2" fontWeight={600}>{title}</Typography>
      {description ? (
        <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 0.5 }}>
          {description}
        </Typography>
      ) : null}
    </Box>
  );
}

export function ExportAction({
  label = 'Download Excel',
  description,
  disabled,
  onExport,
  onExportCsv,
  csvLabel = 'CSV',
}: {
  label?: string;
  description?: string;
  disabled?: boolean;
  onExport: () => void;
  /** Optional secondary plain-CSV download; Excel is the primary format. */
  onExportCsv?: () => void;
  csvLabel?: string;
}) {
  return (
    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} alignItems={{ sm: 'center' }} flexWrap="wrap" useFlexGap>
      {description ? (
        <Typography variant="caption" color="text.secondary">{description}</Typography>
      ) : null}
      <Box sx={{ display: 'flex', gap: 0.5, alignItems: 'center' }}>
        <Button
          variant="outlined"
          size="small"
          disabled={disabled}
          onClick={onExport}
          startIcon={<FileSpreadsheet size={14} aria-hidden="true" />}
        >
          {label}
        </Button>
        {onExportCsv ? (
          <Button
            variant="text"
            size="small"
            disabled={disabled}
            onClick={onExportCsv}
            aria-label={`Download ${csvLabel}`}
          >
            {csvLabel}
          </Button>
        ) : null}
      </Box>
    </Stack>
  );
}

export function ExportCard({
  title,
  description,
  disabled,
  onExport,
  onExportCsv,
}: {
  title: string;
  description: string;
  disabled: boolean;
  onExport: () => void;
  onExportCsv?: () => void;
}) {
  return (
    <Card sx={{ p: 2, height: '100%', display: 'flex', flexDirection: 'column', gap: 1 }}>
      <Typography variant="subtitle2" component="h3" sx={{ lineHeight: 1.35 }}>{title}</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ flex: 1, lineHeight: 1.5 }}>{description}</Typography>
      <Box>
        <ExportAction disabled={disabled} onExport={onExport} onExportCsv={onExportCsv} />
      </Box>
    </Card>
  );
}

export const REPORT_METRIC_DEFINITIONS: Array<{ metric: string; definition: string; owner: string; source: string }> = [
  {
    metric: 'Billed — selected period',
    definition: 'Net rent and utility charges due for the selected calendar month (amount due plus charge adjustments). It is not gross billing before adjustments and excludes charges from earlier periods.',
    owner: 'Reporting backend · rentService.summary via /reports/dashboard & /reports/management',
    source: 'RentCharge',
  },
  {
    metric: 'Collected — selected period',
    definition: 'Confirmed payments and credits applied to charges belonging to the selected month (RentCharge.amountPaidCents). It is money applied to this month\'s charges, not all cash received during the month.',
    owner: 'Reporting backend · rentService.summary via /reports/dashboard & /reports/management',
    source: 'RentCharge',
  },
  {
    metric: 'Open charges — selected period',
    definition: 'Sum of positive balances remaining on charges belonging to the selected month. Charge-level figure, not net of tenant credit.',
    owner: 'Reporting backend · /reports/dashboard',
    source: 'RentCharge',
  },
  {
    metric: 'Collection rate',
    definition: 'Collected divided by billed for the selected period, calculated by the backend as a percentage. Unavailable when no charges were billed rather than shown as 0%.',
    owner: 'Reporting backend · /reports/dashboard',
    source: 'RentCharge',
  },
  {
    metric: 'Total open arrears',
    definition: 'Positive balances on all UNPAID or PARTIAL charges across all periods. Charge-level open balances, not ledger-authoritative tenant arrears and not net of tenant credit.',
    owner: 'Reporting backend · /reports/dashboard & /reports/arrears',
    source: 'RentCharge',
  },
  {
    metric: 'Overdue open balance',
    definition: 'Open charge balances whose due date is before today (Nairobi). It is a subset of total open arrears.',
    owner: 'Reporting backend · /reports/dashboard',
    source: 'RentCharge',
  },
  {
    metric: 'Previous-period comparisons',
    definition: 'Selected calendar month compared with the immediately preceding calendar month in the same client and estate scope. Amount comparisons are unavailable when no charges were recorded for the previous period; rates compare percentage points and are unavailable when either period has no billed charges.',
    owner: 'Reporting backend · /reports/dashboard comparisons',
    source: 'RentCharge',
  },
  {
    metric: 'Occupancy & vacancy',
    definition: 'Current count of active houses marked occupied or vacant, with occupancy rate = occupied ÷ active houses. No historical occupancy snapshots are stored, so occupancy comparison and history are explicitly unavailable; tenancy movements come from Tenancy start/end records.',
    owner: 'Reporting backend · /reports/dashboard',
    source: 'House, Tenancy',
  },
  {
    metric: 'Operational insights',
    definition: 'Deterministic backend checks over live records for the estate scope and month. Each insight includes its count or amount, severity, reason and source. An empty list means every check returned zero; a missing list means insight data was not available, not that operations are clear.',
    owner: 'Reporting backend · /reports/dashboard insights',
    source: 'RentCharge, UtilityReading, BankTransaction, SmsMessage, House',
  },
  {
    metric: 'Utility consumption & billing',
    definition: 'Consumption comes only from APPROVED REGULAR/CLOSING readings (stored in milli-units, shown to 3 decimals). Water (m³) and electricity (kWh) are separate dimensions and are never added together. Pending readings are RECORDED readings awaiting approval. Money includes metered and manual utility charges plus adjustments.',
    owner: 'Reporting backend · /reports/utilities',
    source: 'UtilityReading, UtilityRate, RentCharge, ChargeAdjustment',
  },
  {
    metric: 'Payments in period',
    definition: 'Confirmed Payment records whose paymentDate falls in the selected Nairobi calendar month, scoped by estate. This is cash-receipt timing and includes any origin (manual, M-PESA, bank); it is not the same as Collected, which is measured against charges belonging to the month.',
    owner: 'Reporting backend · /reports/payments',
    source: 'Payment',
  },
  {
    metric: 'SMS delivery',
    definition: 'Message status counts for the selected Nairobi calendar month. Delivery rate = sent ÷ attempted (sent + failed + unknown); unavailable when nothing was attempted. Queued, processing and cancelled messages are not counted as attempted.',
    owner: 'Reporting backend · /reports/sms',
    source: 'SmsMessage',
  },
  {
    metric: 'M-PESA & Banking operations',
    definition: 'Returned only for products included in the client subscription; unknown entitlement hides figures. M-PESA receipt states reconcile to the provider-observed total and verification is a second breakdown of the same receipts. Banking figures come from persisted bank transactions and connection records.',
    owner: 'Reporting backend · product-gated /reports/mpesa & /reports/banking',
    source: 'MpesaTransaction, BankTransaction, BankAccount, BankConnection',
  },
];

export function MetricDefinitions() {
  return (
    <ReportCard
      title="Metric definitions & ownership"
      description="Shared definitions used by the dashboard and every Reports V2 tab. All financial amounts are computed by the backend; the frontend only formats them."
      actions={<Info size={18} color="#006494" aria-hidden="true" />}
    >
      <Stack divider={<Divider flexItem />} spacing={1.5}>
        {REPORT_METRIC_DEFINITIONS.map((item) => (
          <Box key={item.metric} component="dl" sx={{ m: 0 }}>
            <Typography component="dt" variant="subtitle2">{item.metric}</Typography>
            <Typography component="dd" variant="body2" color="text.secondary" sx={{ m: 0, lineHeight: 1.55 }}>
              {item.definition}
            </Typography>
            <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 0.25 }}>
              {item.owner} · source {item.source}
            </Typography>
          </Box>
        ))}
      </Stack>
    </ReportCard>
  );
}
