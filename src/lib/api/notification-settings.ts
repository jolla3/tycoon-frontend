// src/lib/api/notification-settings.ts — estate billing SMS workflow mode and
// per-tenant SMS opt-out preference (billingWorkflow.routes.js).
import { apiClient, type QueryValue } from './client';

export type BillingSmsMode = 'MANUAL' | 'AUTO';

export interface NotificationEstateSetting {
  estateId: string;
  name: string;
  billingSmsMode: BillingSmsMode;
  billingSmsTemplateVersion: string;
  isActive: boolean;
}

export interface NotificationTemplateInfo {
  type: string;
  version: string;
  statementBased: boolean;
  automatic: boolean;
}

export interface NotificationSettings {
  estates: NotificationEstateSetting[];
  templates: NotificationTemplateInfo[];
  automaticModePolicy: string;
  deliveryMetricsEndpoint: string;
}

export interface UpdateNotificationSettingsResult {
  estateId: string;
  name: string;
  billingSmsMode: BillingSmsMode;
  billingSmsTemplateVersion: string;
}

export interface TenantSmsPreferenceResult {
  tenantId: string;
  name: string;
  hasPhone: boolean;
  smsOptOut: boolean;
  smsOptOutAt: string | null;
}

export const notificationSettingsApi = {
  get: (query: { estateId?: string } = {}) =>
    apiClient.get<NotificationSettings>('/notification-settings', query as Record<string, QueryValue>),
  updateEstate: (input: { estateId: string; billingSmsMode: BillingSmsMode }) =>
    apiClient.put<UpdateNotificationSettingsResult>('/notification-settings', input),
  updateTenantPreference: (tenantId: string, input: { smsOptOut: boolean }) =>
    apiClient.patch<TenantSmsPreferenceResult>(`/tenants/${tenantId}/sms-preference`, input),
};
