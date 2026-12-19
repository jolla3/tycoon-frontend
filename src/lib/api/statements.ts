// src/lib/api/statements.ts — immutable BillingStatement views and
// append-only ChargeAdjustment records (billingWorkflow.routes.js).
//
// Statements persist immutable line/total snapshots; paid/balance on lines is
// overlaid live from RentCharge records by the backend. The frontend renders
// those values as returned and never re-sums them into a new balance.
import { apiClient, type QueryValue } from './client';

export type AdjustmentDirection = 'DEBIT' | 'CREDIT';
export type AdjustmentReasonCode =
  | 'GOODWILL'
  | 'BILLING_CORRECTION'
  | 'UTILITY_CORRECTION'
  | 'LATE_FEE_WAIVER'
  | 'LEASE_CONCESSION'
  | 'OTHER';

export const ADJUSTMENT_REASON_LABELS: Record<AdjustmentReasonCode, string> = {
  GOODWILL: 'Goodwill',
  BILLING_CORRECTION: 'Billing correction',
  UTILITY_CORRECTION: 'Utility correction',
  LATE_FEE_WAIVER: 'Late fee waiver',
  LEASE_CONCESSION: 'Lease concession',
  OTHER: 'Other',
};

/** Raw ChargeAdjustment document returned by list/create (Mongo `_id`). */
export interface RawChargeAdjustment {
  _id?: string;
  id?: string;
  clientId?: string;
  estateId?: string;
  tenancyId?: string;
  rentChargeId?: string;
  period?: string;
  direction: AdjustmentDirection;
  amountCents: number;
  appliedChargeCents?: number;
  creditCarryCents?: number;
  reasonCode: AdjustmentReasonCode;
  note?: string | null;
  idempotencyKey?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface ChargeAdjustment {
  id: string;
  rentChargeId: string;
  direction: AdjustmentDirection;
  amountCents: number;
  appliedChargeCents: number;
  creditCarryCents: number;
  reasonCode: AdjustmentReasonCode;
  note: string;
  createdAt: string | null;
}

export interface CreateChargeAdjustmentInput {
  direction: AdjustmentDirection;
  amountCents: number;
  reasonCode: AdjustmentReasonCode;
  note?: string;
  idempotencyKey: string;
}

export interface CreateChargeAdjustmentResult {
  adjustment: RawChargeAdjustment;
  statement: { id: string; revision: number } | null;
  reused: boolean;
}

export interface StatementLine {
  rentChargeId: string;
  chargeType: string;
  description: string;
  billingMethod: 'FIXED' | 'METERED' | 'MANUAL';
  amountDueCents: number;
  adjustmentCents: number;
  netDueCents: number;
  paidCents: number;
  balanceCents: number;
  status: string | null;
  dueDate: string | null;
  period: string;
  utilityType: string | null;
  unitLabel: string | null;
  readingMilli: number | null;
  previousReadingMilli: number | null;
  consumptionMilli: number | null;
  rateMilliCentsPerUnit: number | null;
  rateEffectiveFromPeriod: string | null;
  rateVersion: number | null;
  calculationText: string;
}

export interface StatementTotals {
  billedCents: number;
  adjustmentsCents: number;
  netDueCents: number;
  paidCents: number;
  balanceCents: number;
  status?: string;
}

export interface StatementRevisionMeta {
  id: string;
  revision: number;
  reason: string | null;
  issuedAt: string | null;
  issuedBy: string | null;
  totals: StatementTotals | null;
}

export interface BillingStatementView {
  statementId: string | null;
  statementKey: string | null;
  tenantId: string;
  tenancyId: string;
  estateId: string;
  houseId: string | null;
  period: string;
  revision: number;
  latestRevision: number;
  previousStatementId: string | null;
  reason: string;
  persisted: boolean;
  issuedAt: string | null;
  issuedBy: string | null;
  dueDate: string | null;
  lineItems: StatementLine[];
  totals: StatementTotals;
  snapshotTotals: StatementTotals | null;
  balanceCents: number;
  status: string;
  adjustmentIds: string[];
  adjustments: ChargeAdjustment[];
  revisions: StatementRevisionMeta[];
  currentRevision: number;
}

export interface TenantStatementsResult {
  tenantId: string;
  items: BillingStatementView[];
  total: number;
  periods: string[];
}

export interface StatementDetail extends BillingStatementView {
  current: BillingStatementView;
  revisionHistory: StatementRevisionMeta[];
}

export const statementsApi = {
  listForTenant: (tenantId: string) =>
    apiClient.get<TenantStatementsResult>(`/tenants/${tenantId}/statements`),
  get: (statementId: string) =>
    apiClient.get<StatementDetail>(`/statements/${statementId}`),
  listAdjustments: (chargeId: string) =>
    apiClient.get<RawChargeAdjustment[]>(`/charges/${chargeId}/adjustments`),
  createAdjustment: (chargeId: string, input: CreateChargeAdjustmentInput) =>
    apiClient.post<CreateChargeAdjustmentResult>(`/charges/${chargeId}/adjustments`, input),
};

export type { QueryValue };
