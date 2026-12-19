import { apiClient, type QueryValue } from './client';
import type { House, Paginated } from '@/types/api';

export interface HouseListQuery {
  status?: string;
  search?: string;
  estateId?: string;
  houseTypeId?: string;
  /** true = active only; false = inactive only; omitted = all houses. */
  isActive?: boolean;
  page?: number;
  limit?: number;
}

export interface CreateHouseInput {
  estateId: string;
  houseNumber: string;
  monthlyRent?: number;
  dueDay?: number;
  houseTypeId?: string;
  paymentReferences?: string[];
}

/** estateId cannot be changed after creation. */
export interface UpdateHouseInput {
  houseNumber?: string;
  monthlyRent?: number;
  dueDay?: number;
  paymentReferences?: string[];
  status?: 'occupied' | 'vacant';
  isActive?: boolean;
  houseTypeId?: string | null;
}

export type ChargeType = 'RENT' | 'WATER' | 'ELECTRICITY' | 'OTHER';
export type BillingMethod = 'FIXED' | 'METERED' | 'MANUAL';

export interface HouseBillingConfig {
  _id: string;
  houseId?: string;
  chargeType: ChargeType;
  description?: string;
  billingMethod?: BillingMethod;
  unitLabel?: string | null;
  amountCents: number;
  dueDay?: number;
  frequency?: string;
  isActive?: boolean;
  effectiveFrom?: string;
  effectiveTo?: string | null;
}

/** Input to upsert. The backend assigns _id. */
export type HouseBillingConfigInput = Omit<HouseBillingConfig, '_id' | 'houseId'>;

/**
 * Charge-based totals (sum of open RentCharge balances). This is NOT a ledger
 * balance and says nothing about who owes it; do not present it as the
 * current occupant's liability.
 */
export interface HouseBalance {
  billedCents: number;
  paidCents: number;
  outstandingCents: number;
  currentPeriodOutstandingCents: number;
  period: string;
}

export type HouseOccupancyState = 'OCCUPIED' | 'VACANT' | 'INACTIVE' | string;

export interface HouseTenancyRow {
  _id: string;
  tenantId: string;
  tenantName: string | null;
  tenantPhone?: string | null;
  status: string;
  startAt: string;
  endAt: string | null;
  closeReason: string | null;
  isCurrent: boolean;
}

export interface HouseChargeRow {
  _id: string;
  period: string;
  chargeType: string;
  description: string;
  status: string;
  amountDueCents: number;
  adjustmentCents: number;
  netDueCents: number;
  amountPaidCents: number;
  balanceCents: number;
  dueDate: string | null;
  billingMethod: BillingMethod | string;
  utilityType: 'WATER' | 'ELECTRICITY' | null;
  unitLabel: string | null;
  readingMilli: number | null;
  previousReadingMilli: number | null;
  consumptionMilli: number | null;
  rateMilliCentsPerUnit: number | null;
  rateEffectiveFromPeriod: string | null;
  rateVersion: number | null;
  tenancyId: string | null;
  tenantId: string | null;
  tenantName: string | null;
  isCurrentTenancy: boolean;
  attribution: 'UNATTRIBUTED_LEGACY' | 'CURRENT_TENANCY' | 'PREVIOUS_TENANCY' | string;
}

export interface HouseReadingRow {
  _id: string;
  utilityType: 'WATER' | 'ELECTRICITY' | string;
  period: string;
  kind: string;
  status: string;
  tenancyId: string;
  tenantName: string | null;
  readingMilli: number;
  previousReadingMilli: number | null;
  consumptionMilli: number | null;
  readingAt: string | null;
  approvedAt: string | null;
  note: string;
  reason: string;
  createdAt: string;
}

export interface HouseOutstandingReading {
  utilityType: 'WATER' | 'ELECTRICITY' | string;
  period: string;
  reason: 'PENDING_APPROVAL' | 'MISSING_APPROVED_READING' | string;
  readingId: string | null;
  readingMilli: number | null;
}

export interface HousePaymentRow {
  _id: string;
  origin: string;
  status: string;
  amountCents: number;
  paymentDate: string;
  paymentReference: string | null;
  tenderMethod: string | null;
  receiptReference: string | null;
  tenantId: string | null;
  tenantName: string | null;
  tenancyId: string | null;
  period: string | null;
  isCurrentTenancy: boolean;
}

export interface HouseMonthlyRow {
  period: string;
  billedCents: number;
  paidCents: number;
  outstandingCents: number;
  chargeCount: number;
  status: string;
}

export interface HouseUtilityTypeSummary {
  utilityType: 'WATER' | 'ELECTRICITY' | string;
  billedCents: number;
  paidCents: number;
  outstandingCents: number;
  chargeCount: number;
  approvedReadings: number;
  pendingReadings: number;
  readingCount: number;
}

export interface HouseUtilityOtherSummary {
  chargeType: string;
  billedCents: number;
  paidCents: number;
  outstandingCents: number;
  chargeCount: number;
}

export interface HouseDetail extends House {
  estate?: { _id: string; name: string; address?: string; currency?: string; defaultDueDay?: number } | null;
  estateId: string;
  houseType?: { _id: string; name: string; defaultDueDay?: number; defaultRentCents?: number; billingSmsMode?: string } | null;
  tenant?: { _id: string; name: string; phone?: string; status?: string } | null;
  balance?: HouseBalance;
  occupancyState?: HouseOccupancyState;
  state?: HouseOccupancyState;
  totals?: {
    billedCents: number;
    paidCents: number;
    outstandingCents: number;
    overdueCents: number;
    currentPeriodOutstandingCents: number;
    period: string;
  };
  billingConfigs?: HouseBillingConfig[];
  fixedConfigs?: HouseBillingConfig[];
  meteredConfigs?: HouseBillingConfig[];
  manualConfigs?: HouseBillingConfig[];
  tenancies?: HouseTenancyRow[];
  currentTenancy?: (HouseTenancyRow & {
    tenant: { _id: string; name: string | null; phone: string | null } | null;
  }) | null;
  previousTenancies?: HouseTenancyRow[];
  charges?: HouseChargeRow[];
  currentPeriodCharges?: HouseChargeRow[];
  monthly?: HouseMonthlyRow[];
  readings?: HouseReadingRow[];
  readingsSummary?: {
    total: number;
    approved: number;
    pending: number;
    rejected: number;
    latestByType: Record<string, HouseReadingRow | undefined>;
  };
  outstandingReadings?: HouseOutstandingReading[];
  payments?: HousePaymentRow[];
  utilitySummary?: {
    scope?: 'current_period';
    period: string;
    billedCents: number;
    paidCents: number;
    outstandingCents: number;
    chargeCount: number;
    approvedReadingCount: number;
    pendingReadingCount: number;
    byType?: {
      WATER: HouseUtilityTypeSummary;
      ELECTRICITY: HouseUtilityTypeSummary;
    };
    other?: HouseUtilityOtherSummary;
    allPeriods?: {
      scope?: 'all_periods';
      billedCents: number;
      paidCents: number;
      outstandingCents: number;
      chargeCount: number;
      other: HouseUtilityOtherSummary;
    };
  };
  activity?: Array<{
    _id?: string;
    action: string;
    resource?: string;
    description?: string;
    createdAt?: string;
  }>;
}

export const housesApi = {
  list: (query: HouseListQuery = {}) =>
    apiClient.get<Paginated<HouseDetail>>('/houses', query as Record<string, QueryValue>),
  get: (id: string) => apiClient.get<HouseDetail>(`/houses/${id}`),
  create: (input: CreateHouseInput) => apiClient.post<House>('/houses', input),
  update: (id: string, updates: UpdateHouseInput) => apiClient.patch<House>(`/houses/${id}`, updates),
  listBillingConfig: (houseId: string) =>
    apiClient.get<HouseBillingConfig[]>(`/houses/${houseId}/billing-config`),
  upsertBillingConfig: (houseId: string, input: HouseBillingConfigInput) =>
    apiClient.put<HouseBillingConfig>(`/houses/${houseId}/billing-config`, input),
  /** Deactivates one config by its _id. */
  deactivateBillingConfig: (houseId: string, configId: string) =>
    apiClient.post<HouseBillingConfig>(`/houses/${houseId}/billing-config/${configId}/deactivate`),
};
