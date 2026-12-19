import { describe, expect, it } from 'vitest';
import {
  deliveryRateLabel,
  metricsStatusRows,
  metricsSummaryRows,
  smsStatementLabel,
  statementSmsResultNotice,
  templateLabel,
} from './sms-v2';
import type { SmsDeliveryMetrics } from '@/lib/api/sms';

const metrics: SmsDeliveryMetrics = {
  period: '2026-12', type: null, total: 4,
  byStatus: { queued: 1, processing: 0, sent: 2, failed: 1, unknown: 0, cancelled: 0 },
  byType: { billing_notification: 3, broadcast: 1 },
  byTemplateVersion: { 'billing_notification:v3': 3 },
  segments: 5, statementLinked: 3, protectedCount: 1,
  deliveryRatePercent: 66.7, failureRatePercent: 33.3,
};

describe('sms v2 helpers', () => {
  it('renders backend metrics without estimating missing rates', () => {
    expect(deliveryRateLabel(66.7)).toBe('66.7%');
    expect(deliveryRateLabel(null)).toBe('Not available');
    expect(metricsSummaryRows(metrics).find((r) => r.label === 'Delivery rate')?.value).toBe('66.7%');
    expect(metricsStatusRows(metrics).find((r) => r.label === 'sent')?.value).toBe('2');
    expect(metricsSummaryRows(undefined)).toEqual([]);
  });

  it('labels statement links from stored message fields', () => {
    expect(smsStatementLabel({ statementId: 's1', statementRevision: 2, templateVersion: 'billing_notification:v3' }))
      .toBe('Statement s1 · r2 · billing_notification:v3');
    expect(smsStatementLabel({ statementId: null, statementRevision: null, templateVersion: null })).toBeNull();
  });

  it('formats statement send notices with reuse vs new state', () => {
    const base = {
      jobId: 'job1', status: 'queued', statementId: 's1', statementRevision: 3,
      templateVersion: 'billing_notification:v3', segments: 2, forceResend: false,
    };
    expect(statementSmsResultNotice({ ...base, reused: true })).toMatch(/already queued/);
    expect(statementSmsResultNotice({ ...base, reused: false })).toMatch(/Delivery is not yet confirmed/);
  });

  it('maps template labels and preserves unknown types', () => {
    expect(templateLabel('billing_notification')).toMatch(/Billing statement/);
    expect(templateLabel('custom_x')).toBe('custom_x');
    expect(templateLabel(null)).toBe('Not available');
  });
});
