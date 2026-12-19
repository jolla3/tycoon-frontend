import { Chip } from '@mui/material';
import { AlertTriangle, CheckCircle2, Circle, Clock, Info, XCircle } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { rentStatusMeta, matchStatusMeta, processingStateMeta, paymentStatusMeta, paymentOriginMeta } from '@/lib/formatting/status';
import type { MatchStatus, PaymentOrigin, PaymentStatus, RentStatus, TransactionProcessingState } from '@/types/api';

function chipIcon(Icon: LucideIcon) {
  return <Icon size={14} aria-hidden="true" />;
}

const RENT_STATUS_ICON: Record<RentStatus, LucideIcon> = {
  PAID: CheckCircle2,
  PARTIAL: Clock,
  UNPAID: AlertTriangle,
  OVERPAID: Info,
};

const MATCH_STATUS_ICON: Record<MatchStatus, LucideIcon> = {
  MATCHED: CheckCircle2,
  UNMATCHED: AlertTriangle,
  PARTIAL: Clock,
  MANUAL_REVIEW: AlertTriangle,
};

const PROCESSING_STATE_ICON: Record<TransactionProcessingState, LucideIcon> = {
  RECEIVED: Circle,
  CLAIMED: Clock,
  POSTED: CheckCircle2,
  FAILED_RETRYABLE: AlertTriangle,
  FAILED_TERMINAL: XCircle,
  MANUAL_REVIEW: AlertTriangle,
};

const PAYMENT_STATUS_ICON: Record<PaymentStatus, LucideIcon> = {
  CONFIRMED: CheckCircle2,
  REVERSED: XCircle,
};

export function RentStatusChip({ status }: { status: RentStatus }) {
  const meta = rentStatusMeta[status];
  return <Chip size="small" label={meta.label} icon={chipIcon(RENT_STATUS_ICON[status])} color={meta.color} variant={meta.color === 'error' ? 'filled' : 'outlined'} />;
}

export function MatchStatusChip({ status }: { status: MatchStatus }) {
  const meta = matchStatusMeta[status];
  return <Chip size="small" label={meta.label} icon={chipIcon(MATCH_STATUS_ICON[status])} color={meta.color} variant="outlined" />;
}

export type ConnectionStatus = 'pending' | 'connected' | 'failed';

const CONNECTION_STATUS_META: Record<ConnectionStatus, { label: string; color: 'warning' | 'success' | 'error'; icon: LucideIcon }> = {
  pending: { label: 'Pending', color: 'warning', icon: Clock },
  connected: { label: 'Connected', color: 'success', icon: CheckCircle2 },
  failed: { label: 'Failed', color: 'error', icon: XCircle },
};

export function ConnectionStatusChip({ status }: { status: ConnectionStatus | string }) {
  const meta = CONNECTION_STATUS_META[status as ConnectionStatus] ?? {
    label: String(status || 'Unknown'),
    color: 'warning' as const,
    icon: Info,
  };
  return <Chip size="small" label={meta.label} icon={chipIcon(meta.icon)} color={meta.color} variant="outlined" />;
}

export function ProcessingStateChip({ state }: { state: TransactionProcessingState }) {
  const meta = processingStateMeta[state];
  return <Chip size="small" label={meta.label} icon={chipIcon(PROCESSING_STATE_ICON[state])} color={meta.color} variant="outlined" />;
}

/** REVERSED is rendered as a filled error chip so it can never read as collected money. */
export function PaymentStatusChip({ status }: { status: PaymentStatus }) {
  const meta = paymentStatusMeta[status];
  return <Chip size="small" label={meta.label} icon={chipIcon(PAYMENT_STATUS_ICON[status])} color={meta.color} variant={status === 'REVERSED' ? 'filled' : 'outlined'} />;
}

export function PaymentOriginChip({ origin }: { origin: PaymentOrigin }) {
  return <Chip size="small" label={paymentOriginMeta[origin]} variant="outlined" />;
}
