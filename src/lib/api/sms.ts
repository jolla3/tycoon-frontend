// src/lib/api/sms.ts — routes/sms.routes.js
import { apiClient, type QueryValue } from './client';
import type { SmsMessage } from '@/types/api';

export type SmsRecipientGroup = 'ALL_TENANTS' | 'ESTATE' | 'SELECTED_TENANTS' | 'ARREARS' | 'OUTSTANDING';

export interface SendSmsInput {
  message: string;
  /** Required by backend: resolve recipient from tenant or house under client scope */
  tenantId?: string;
  houseId?: string;
  forceResend?: boolean;
}

export interface BroadcastSmsInput {
  recipientGroup: SmsRecipientGroup;
  estateId?: string;
  tenantIds?: string[];
  /** Required for custom/general; optional when type is a server template campaign */
  message?: string;
  type?: 'broadcast' | 'billing_notification' | 'arrears_notice' | 'rent_reminder';
  period?: string;
  forceResend?: boolean;
}

export interface BroadcastResult {
  broadcastId: string;
  recipientsResolved?: number;
  messagesQueued?: number;
  status?: string;
  [key: string]: unknown;
}

export interface PreviewSmsInput {
  template?: 'billing_notification' | 'rent_reminder' | 'arrears_notice' | 'payment_confirmation';
  tenantId?: string;
  houseId?: string;
  period?: string;
  tenantName?: string;
  houseNumber?: string;
  phone?: string;
  rentCents?: number;
  waterCents?: number;
  electricityCents?: number;
  otherCents?: number;
  previousArrearsCents?: number;
  paidCents?: number;
  totalOutstandingCents?: number;
  dueDate?: string;
}

export interface PreviewSmsResult {
  message: string;
  template?: string;
  notificationVersion?: string | null;
  templateVersion?: string | null;
  statementId?: string | null;
  statementRevision?: number | null;
  period?: string | null;
  recipient?: string | null;
  segments?: number;
  variables?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface SendStatementInput {
  tenantId?: string;
  houseId?: string;
  period?: string;
  forceResend?: boolean;
}

export interface SendStatementResult {
  jobId: string;
  status: string;
  reused: boolean;
  statementId: string | null;
  statementRevision: number;
  templateVersion: string;
  segments: number;
  forceResend: boolean;
}

export interface SmsDeliveryMetrics {
  period: string | null;
  type: string | null;
  total: number;
  byStatus: Record<string, number>;
  byType: Record<string, number>;
  byTemplateVersion: Record<string, number>;
  segments: number;
  statementLinked: number;
  protectedCount: number;
  deliveryRatePercent: number | null;
  failureRatePercent: number | null;
}

export const smsApi = {
  send: (input: SendSmsInput) => apiClient.post<{ jobId: string; status: string }>('/sms/send', input),
  sendStatement: (input: SendStatementInput) =>
    apiClient.post<SendStatementResult>('/sms/statement', input),
  broadcast: (input: BroadcastSmsInput) => apiClient.post<BroadcastResult>('/sms/broadcast', input),
  preview: (input: PreviewSmsInput) => apiClient.post<PreviewSmsResult>('/sms/preview', input),
  metrics: (query: { period?: string; type?: string } = {}) =>
    apiClient.get<SmsDeliveryMetrics>('/sms/metrics', query as Record<string, QueryValue>),
  history: () => apiClient.get<SmsMessage[]>('/sms/history'),
};
