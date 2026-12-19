// Pure helpers for SMS V2 templates, preferences, statement links and metrics.
import type { SendStatementResult, SmsDeliveryMetrics } from '@/lib/api/sms';
import type { SmsMessage } from '@/types/api';
import { UNAVAILABLE } from '@/lib/formatting/currency';

export const SMS_TEMPLATE_LABELS: Record<string, string> = {
  billing_notification: 'Billing statement notification',
  rent_reminder: 'Rent reminder',
  arrears_notice: 'Arrears notice',
  payment_confirmation: 'Payment confirmation',
  broadcast: 'Broadcast / custom',
};

export function templateLabel(type: string | null | undefined): string {
  if (!type) return UNAVAILABLE;
  return SMS_TEMPLATE_LABELS[type] ?? type;
}

export function billingSmsModeLabel(mode: string | null | undefined): string {
  if (mode === 'AUTO') return 'AUTO — scheduled billing statements queue automatically';
  if (mode === 'MANUAL') return 'MANUAL — operators send statement SMS explicitly';
  return UNAVAILABLE;
}

export function deliveryRateLabel(percent: number | null | undefined): string {
  return typeof percent === 'number' && Number.isFinite(percent) ? `${percent}%` : UNAVAILABLE;
}

export interface MetricRow {
  label: string;
  value: string;
}

export function metricsStatusRows(metrics: SmsDeliveryMetrics | undefined): MetricRow[] {
  if (!metrics) return [];
  const statuses = ['queued', 'processing', 'sent', 'failed', 'unknown', 'cancelled'];
  return statuses.map((status) => ({
    label: status,
    value: String(metrics.byStatus?.[status] ?? 0),
  }));
}

export function metricsSummaryRows(metrics: SmsDeliveryMetrics | undefined): MetricRow[] {
  if (!metrics) return [];
  return [
    { label: 'Total messages', value: String(metrics.total) },
    { label: 'Segments (backend count)', value: String(metrics.segments) },
    { label: 'Statement-linked messages', value: String(metrics.statementLinked) },
    { label: 'Protected (G5) messages', value: String(metrics.protectedCount) },
    { label: 'Delivery rate', value: deliveryRateLabel(metrics.deliveryRatePercent) },
    { label: 'Failure rate', value: deliveryRateLabel(metrics.failureRatePercent) },
  ];
}

export function statementSmsResultNotice(result: SendStatementResult): string {
  if (result.reused) {
    return `Statement SMS already queued (job ${result.jobId}) using template ${result.templateVersion}, statement revision ${result.statementRevision}, ${result.segments} segment(s).`;
  }
  return `Statement SMS queued (job ${result.jobId}) using template ${result.templateVersion}, statement revision ${result.statementRevision}, ${result.segments} segment(s). Delivery is not yet confirmed.`;
}

export function smsStatementLabel(message: Pick<SmsMessage, 'statementId' | 'statementRevision' | 'templateVersion'>): string | null {
  if (!message.statementId && message.statementRevision == null) return null;
  const revision = message.statementRevision != null ? `r${message.statementRevision}` : 'revision not recorded';
  return `Statement ${message.statementId ?? 'derived'} · ${revision}${message.templateVersion ? ` · ${message.templateVersion}` : ''}`;
}

/** Cost is not provided by the backend; never estimate it. */
export function smsCostLabel(): string {
  return UNAVAILABLE;
}
