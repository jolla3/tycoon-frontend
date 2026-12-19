import { apiClient, type QueryValue } from './client';
import type { Paginated, Payment, PaymentOrigin } from '@/types/api';

export type TenderMethod = 'CASH' | 'MPESA' | 'BANK_TRANSFER' | 'CHEQUE' | 'OTHER';

export interface ManualPaymentInput {
  /** Explicit ownership: the operator picks the tenant, then one of that tenant's tenancies/houses. */
  tenantId: string;
  tenancyId: string;
  houseId: string;
  amountCents: number;
  paymentDate: string;
  tenderMethod: TenderMethod;
  /** Client-generated once per intended submission; retries must reuse the same key. */
  idempotencyKey: string;
  paymentReference?: string;
  period?: string;
}

/** GET /payments/tenant-context — the chosen tenant's houses/tenancies and account figures. */
export interface TenantPaymentContext {
  tenant: { _id: string; name: string; phone?: string; status?: string };
  paymentDate: string | null;
  tenancies: Array<{
    tenancyId: string;
    houseId: string;
    houseNumber: string | null;
    status: 'ACTIVE' | 'CLOSED';
    startAt: string;
    endAt: string | null;
    /** null when no paymentDate was supplied. */
    coversPaymentDate: boolean | null;
  }>;
  account: { creditCents: number; outstandingCents: number; netCents: number };
}

/** One selectable tenancy. Kept for legacy manual-options consumers. */
export interface TenancyOption {
  tenancyId: string;
  tenantName: string;
  startAt: string;
  endAt: string | null;
  status: 'ACTIVE' | 'CLOSED';
  coversPeriod: boolean;
  reason: string | null;
}

export interface EligibleSelection {
  items: TenancyOption[];
  page: number;
  limit: number;
  total: number;
  hasMore: boolean;
  search: string;
}

/** GET /payments/manual-options (legacy / edge-case). */
export interface ManualPaymentOptions {
  houseId: string;
  period: string;
  resolution: 'UNIQUE' | 'AMBIGUOUS' | 'NONE';
  defaultTenancyId: string | null;
  eligibleTotal?: number;
  eligibleSelection?: EligibleSelection;
  options: TenancyOption[];
  page?: number;
  limit?: number;
  total?: number;
  hasMore?: boolean;
}

/** GET /payments/manual-context — occupancy + tenant balance for the record form. */
export interface ManualPaymentContext {
  houseId: string;
  houseNumber: string;
  houseStatus: string;
  isActive: boolean;
  paymentDate: string;
  occupancy: {
    ok: boolean;
    reason: string | null;
    tenancyId: string | null;
    tenantId: string | null;
  };
  tenant: { _id: string; name: string; phone?: string; status?: string } | null;
  /** Tenant ledger balance in cents; null when unavailable (never treat as 0). */
  tenantBalanceCents: number | null;
  creditCents?: number | null;
  outstandingCents?: number | null;
}

export interface ManualReceiptSummary {
  _id: string;
  houseId: string;
  tenantId: string;
  occupancyTenancyId: string;
  paymentDateLocal: string;
  period: string;
  tenderMethod: TenderMethod;
  amountCents: number;
  paymentReference: string | null;
  idempotencyKey: string;
  creditAppliedCents: number;
  receiptAppliedCents: number;
  newCreditCents: number;
}

export interface ManualPaymentResult {
  receipt?: ManualReceiptSummary | null;
  payment: Payment | null;
  payments?: Payment[];
  allocations: Array<{
    rentChargeId: string;
    amountCents: number;
    chargeType: string;
    period: string;
    tenancyId?: string;
    houseId?: string;
    paymentId?: string;
    origin?: string;
  }>;
  reused?: boolean;
  tenancyId?: string | null;
  tenantId?: string | null;
  unappliedCents?: number;
  remainingBalanceCents?: number | null;
  balanceBeforeCents?: number | null;
  balanceAfterCents?: number | null;
  creditBeforeCents?: number | null;
  creditAfterCents?: number | null;
  outstandingBeforeCents?: number | null;
  outstandingAfterCents?: number | null;
  plan?: {
    creditAppliedCents: number;
    receiptAppliedCents: number;
    newCreditCents: number;
  } | null;
  tenant?: { _id: string; name: string; phone?: string } | null;
}

export type MoneyInSort = 'NEWEST' | 'OLDEST' | 'AMOUNT_DESC' | 'AMOUNT_ASC';
export type MoneyInAllocationFilter = 'ALL' | 'ALLOCATED' | 'PARTIAL' | 'UNALLOCATED' | 'UNKNOWN';
export type MoneyInReconciliationFilter = 'ALL' | 'VERIFIED' | 'EXCEPTIONS';

export interface MoneyInQuery {
  page?: number;
  limit?: number;
  houseId?: string;
  tenantId?: string;
  estateId?: string;
  /** Canonical receipt source filter. CREDIT applications are never listed as receipts. */
  origin?: Exclude<PaymentOrigin, 'CREDIT'>;
  tenderMethod?: TenderMethod;
  search?: string;
  sort?: MoneyInSort;
  allocation?: MoneyInAllocationFilter;
  reconciliation?: MoneyInReconciliationFilter;
  period?: string;
  startDate?: string;
  endDate?: string;
}

export interface PaymentBreakdownRow {
  key: string;
  label: string;
  count: number;
  receivedCents: number;
  receiptAppliedCents: number;
  creditAppliedCents: number;
  newCreditCents: number;
  dimension?: string;
}

export interface PaymentListSummary {
  receiptCount: number;
  receivedCents: number;
  receiptAppliedCents: number;
  creditAppliedCents: number;
  newCreditCents: number;
  allocationComplete: boolean;
  knownAllocationRows: number;
  exceptionCount: number;
  note: string;
  charges: {
    period: string;
    chargeCount: number;
    billedCents: number;
    paidCents: number;
    outstandingCents: number;
    openChargeCount: number;
    openOutstandingCents: number;
    overdueCents: number;
  };
}

export interface PaymentListResponse extends Paginated<Payment> {
  summary?: PaymentListSummary;
  breakdowns?: {
    bySource: PaymentBreakdownRow[];
    byStatus: PaymentBreakdownRow[];
    byTenderMethod: PaymentBreakdownRow[];
    byAllocation: PaymentBreakdownRow[];
    exceptions: {
      count: number;
      legacyRows: number;
      amountInconsistentRows: number;
      filter: string;
    };
  };
  appliedFilters?: {
    origin: Exclude<PaymentOrigin, 'CREDIT'> | null;
    tenderMethod: TenderMethod | null;
    search: string | null;
    sort: MoneyInSort;
    allocation: MoneyInAllocationFilter;
    reconciliation: MoneyInReconciliationFilter;
    period: string;
  };
}

export const paymentsApi = {
  list: (query: MoneyInQuery = {}) =>
    apiClient.get<PaymentListResponse>('/payments', query as Record<string, QueryValue>),
  manualOptions: (query: {
    houseId: string; period?: string; page?: number; limit?: number; search?: string;
    eligiblePage?: number; eligibleLimit?: number; eligibleSearch?: string;
  }) =>
    apiClient.get<ManualPaymentOptions>('/payments/manual-options', query as Record<string, QueryValue>),
  manualContext: (query: { houseId: string; paymentDate?: string }) =>
    apiClient.get<ManualPaymentContext>('/payments/manual-context', query as Record<string, QueryValue>),
  tenantContext: (query: { tenantId: string; paymentDate?: string }) =>
    apiClient.get<TenantPaymentContext>('/payments/tenant-context', query as Record<string, QueryValue>),
  create: (input: ManualPaymentInput) => apiClient.post<ManualPaymentResult>('/payments', input),
};
