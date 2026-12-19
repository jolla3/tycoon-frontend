import { apiClient, type QueryValue } from './client';
import type { Payment, PaymentStatus, Tenant } from '@/types/api';
import type { KnownArrears } from '@/types/financial';

export interface CreateTenantInput {
  name: string;
  phone: string;
  houseId: string;
  moveInDate?: string;
}

/** PATCH accepts these fields only. Moving a tenant uses the dedicated move route. */
export interface UpdateTenantInput {
  name?: string;
  phone?: string;
  status?: string;
  moveOutDate?: string;
}

export interface TenantListQuery {
  estateId?: string;
}

/** Open-charge totals per period. Not a ledger balance. */
export interface TenantMonthlyRow {
  period: string;
  billedCents: number;
  paidCents: number;
  outstandingCents: number;
}

/**
 * Charge-based account totals are separate from ledger-known arrears.
 * outstandingCents is the estate-scoped open RentCharge balance.
 * knownArrearsCents (from KnownArrears) is a nullable ledger lower bound.
 * Never substitute one figure for the other.
 */
export interface TenantFinancials extends KnownArrears {
  billedCents: number;
  paidCents: number;
  outstandingCents: number;
  /** Open charges past their due date. Charge-based, independent of the ledger figure. */
  overdueCents: number;
  oldestUnpaidPeriod: string | null;
  currentPeriod: string;
}

/**
 * Four distinct concepts — never interchangeable:
 * received (gross money in), appliedToRent (allocated to charges), credit (available), outstanding (owed).
 */
export interface TenantAccount {
  receivedCents: number;
  billedCents: number;
  appliedToRentCents: number;
  appliedFromCreditCents: number;
  creditCents: number;
  outstandingCents: number;
  netCents: number;
}

export interface TenantPaymentHistoryRow {
  kind: 'manual_receipt' | 'payment' | 'mpesa_surplus';
  id: string;
  origin: string;
  status: string;
  paymentDate: string;
  paymentDateLocal: string | null;
  reference: string | null;
  tenderMethod: string | null;
  houseId: string | null;
  houseNumber: string | null;
  tenancyId: string | null;
  grossCents: number;
  appliedToRentCents: number;
  appliedFromCreditCents: number;
  newCreditCents: number;
  allocations?: Array<{
    rentChargeId: string;
    amountCents: number;
    chargeType: string;
    period: string;
    tenancyId: string | null;
  }>;
}

export interface TenantTenancyRow {
  _id: string;
  houseId: string;
  houseNumber: string | null;
  houseStatus?: string | null;
  houseActive?: boolean;
  status: string;
  startAt: string;
  endAt: string | null;
  closeReason: string | null;
  isCurrent: boolean;
}

export interface TenantStatementRow {
  _id: string;
  tenancyId: string;
  houseId: string | null;
  period: string;
  revision: number;
  reason: string;
  dueDate: string | null;
  totals: {
    billedCents?: number;
    adjustmentsCents?: number;
    netDueCents?: number;
    paidCents?: number;
    balanceCents?: number;
    status?: string;
    [key: string]: unknown;
  } | null;
  lineCount: number;
  createdAt?: string;
}

export interface TenantAdjustmentRow {
  _id: string;
  rentChargeId: string;
  tenancyId: string;
  period: string;
  direction: 'DEBIT' | 'CREDIT' | string;
  amountCents: number;
  appliedChargeCents: number;
  creditCarryCents: number;
  reasonCode: string;
  note: string;
  status: string;
  createdAt?: string;
}

export interface TenantUtilityReadingRow {
  _id: string;
  houseId: string;
  houseNumber: string | null;
  tenancyId: string;
  utilityType: 'WATER' | 'ELECTRICITY' | string;
  period: string;
  kind: string;
  status: string;
  readingMilli: number;
  previousReadingMilli: number | null;
  consumptionMilli: number | null;
  readingAt: string | null;
  approvedAt: string | null;
  note: string;
  reason: string;
  createdAt?: string;
}

export interface TenantUtilityChargeRow {
  _id: string;
  period: string;
  chargeType: string;
  utilityType: 'WATER' | 'ELECTRICITY' | string | null;
  description: string;
  billingMethod: 'FIXED' | 'METERED' | 'MANUAL' | string;
  unitLabel: string | null;
  amountDueCents: number;
  adjustmentCents: number;
  netDueCents: number;
  amountPaidCents: number;
  balanceCents: number;
  status: string;
  readingMilli: number | null;
  previousReadingMilli: number | null;
  consumptionMilli: number | null;
}

export interface TenantUtilityTypeSummary {
  utilityType: 'WATER' | 'ELECTRICITY' | string;
  billedCents: number;
  paidCents: number;
  outstandingCents: number;
  chargeCount: number;
  approvedReadings: number;
  pendingReadings: number;
  rejectedReadings: number;
  readingCount: number;
}

export interface TenantDetail extends Tenant {
  smsOptOut?: boolean;
  smsOptOutAt?: string | null;
  smsPreference?: {
    smsOptOut: boolean;
    smsOptOutAt: string | null;
    hasPhone: boolean;
  };
  tenancies?: TenantTenancyRow[];
  currentTenancy?: TenantTenancyRow | null;
  previousTenancies?: TenantTenancyRow[];
  statements?: TenantStatementRow[];
  adjustments?: TenantAdjustmentRow[];
  utilityReadings?: TenantUtilityReadingRow[];
  utilityCharges?: TenantUtilityChargeRow[];
  otherCharges?: TenantUtilityChargeRow[];
  utilitySummary?: {
    /** All-period totals; `currentPeriod` carries the current period slice. */
    scope?: 'all_periods';
    period?: string;
    approvedReadingCount: number;
    pendingReadingCount: number;
    rejectedReadingCount?: number;
    readingCount?: number;
    billedCents: number;
    paidCents: number;
    outstandingCents: number;
    chargeCount?: number;
    currentPeriod?: {
      scope?: 'current_period';
      period: string;
      billedCents: number;
      paidCents: number;
      outstandingCents: number;
      chargeCount: number;
    };
    byType?: {
      WATER: TenantUtilityTypeSummary;
      ELECTRICITY: TenantUtilityTypeSummary;
    };
    other?: {
      chargeType: string;
      billedCents: number;
      paidCents: number;
      outstandingCents: number;
      chargeCount: number;
    };
  };
  account?: TenantAccount;
  paymentHistory?: TenantPaymentHistoryRow[];
  house?: { _id: string; houseNumber: string; status?: string; houseTypeId?: string } | null;
  estate?: { _id: string; name: string; address?: string } | null;
  financials?: TenantFinancials;
  monthly?: TenantMonthlyRow[];
  billingHistory?: Array<{
    _id: string;
    period: string;
    chargeType: string;
    description?: string;
    billingMethod?: 'FIXED' | 'METERED' | 'MANUAL';
    utilityType?: 'WATER' | 'ELECTRICITY' | null;
    unitLabel?: string | null;
    amountDueCents: number;
    adjustmentCents?: number;
    netDueCents?: number;
    amountPaidCents: number;
    balanceCents: number;
    status: string;
    dueDate?: string | null;
    readingMilli?: number | null;
    previousReadingMilli?: number | null;
    consumptionMilli?: number | null;
    rateMilliCentsPerUnit?: number | null;
    rateEffectiveFromPeriod?: string | null;
    rateVersion?: number | null;
  }>;
  /** May include REVERSED rows. Reversed payments are not collected money. */
  payments?: Array<Pick<Payment, '_id' | 'amountCents' | 'paymentDate' | 'paymentReference' | 'period' | 'houseId'> & { status: PaymentStatus }>;
  smsHistory?: Array<{
    _id: string;
    phoneNumber: string;
    message: string;
    status: string;
    type?: string;
    notificationVersion?: string | null;
    templateVersion?: string | null;
    statementId?: string | null;
    statementRevision?: number | null;
    segmentCount?: number | null;
    deliveryMode?: 'STANDARD' | 'G5_PROTECTED';
    dispatchMode?: 'ENABLED' | 'SUPPRESSED';
    failureReason?: string | null;
    createdAt?: string;
    sentAt?: string;
  }>;
  activity?: Array<{
    _id?: string;
    action: string;
    resource?: string | null;
    resourceId?: string | null;
    description?: string;
    createdAt?: string;
  }>;
}

export const tenantsApi = {
  /** Unpaginated on the backend. estateId narrows server-side; a restricted user is always limited to their allowed estates. */
  list: (query: TenantListQuery = {}) => apiClient.get<Tenant[]>('/tenants', query as Record<string, QueryValue>),
  get: (id: string) => apiClient.get<TenantDetail>(`/tenants/${id}`),
  create: (input: CreateTenantInput) => apiClient.post<Tenant>('/tenants', input),
  update: (id: string, updates: UpdateTenantInput) => apiClient.patch<Tenant>(`/tenants/${id}`, updates),
  move: (id: string, houseId: string) => apiClient.post<Tenant>(`/tenants/${id}/move`, { houseId }),
};
