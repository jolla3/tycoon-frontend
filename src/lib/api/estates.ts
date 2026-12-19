import { apiClient } from './client';
import type { Estate } from '@/types/api';

export interface EstateMetrics {
  houseCount: number;
  activeHouseCount?: number;
  inactiveHouseCount?: number;
  totalHouseCount?: number;
  occupiedHouses: number;
  vacantHouses: number;
  unclassifiedHouses?: number;
  tenantCount: number;
  houseTypeCount?: number;
  period?: string;
  billedCents: number;
  collectedCents: number;
  outstandingCents: number;
  openOutstandingCents?: number;
  collectionRatePercent: number | null;
}

export interface EstateWithMetrics extends Estate {
  defaultDueDay?: number;
  billingSmsMode?: 'MANUAL' | 'AUTO';
  billingSmsTemplateVersion?: string;
  metrics?: EstateMetrics;
}

export interface EstateHouseTypeRow {
  houseTypeId: string | null;
  name: string;
  houseCount: number;
  occupied: number;
  vacant: number;
  billedCents: number;
  collectedCents: number;
  outstandingCents: number;
}

export interface EstateInsight {
  id: string;
  severity: 'info' | 'success' | 'warning' | 'critical' | string;
  title: string;
  detail: string;
}

export interface EstateInventoryHouse {
  _id: string;
  houseNumber: string;
  status: string;
  isActive: boolean;
  houseTypeId: string | null;
  houseTypeName: string | null;
  tenantId: string | null;
  tenantName: string | null;
  currentPeriodOutstandingCents: number;
}

export interface EstateInventory {
  totalHouses: number;
  activeHouses: number;
  inactiveHouses: number;
  occupiedHouses: number;
  vacantHouses: number;
  unclassifiedHouses: number;
  houses: EstateInventoryHouse[];
}

export interface EstateTenantRow {
  _id: string;
  name: string;
  phone: string | null;
  status: string;
  houseId: string | null;
  houseNumber: string | null;
  moveInDate: string | null;
}

export interface EstateMovement {
  id: string;
  type: 'MOVE_IN' | 'MOVE_OUT' | string;
  status: string;
  occurredAt: string;
  tenancyId: string;
  tenantId: string;
  tenantName: string;
  houseId: string;
  houseNumber: string;
  closeReason: string | null;
}

export interface EstateUtilityReadingRow {
  _id: string;
  houseId: string;
  houseNumber: string | null;
  tenancyId: string;
  tenantName: string | null;
  utilityType: 'WATER' | 'ELECTRICITY' | string;
  period: string;
  kind: string;
  status: string;
  readingMilli: number;
  previousReadingMilli: number | null;
  consumptionMilli: number | null;
  readingAt: string | null;
  createdAt: string;
}

export interface EstateUtilityTypeSummary {
  utilityType: 'WATER' | 'ELECTRICITY' | string;
  billedCents: number;
  paidCents: number;
  outstandingCents: number;
  chargeCount: number;
  approvedReadings: number;
  pendingReadings: number;
  rejectedReadings: number;
  readingCount: number;
  latestRate: {
    _id: string;
    utilityType: string;
    rateMilliCentsPerUnit: number;
    effectiveFromPeriod: string;
    version: number;
  } | null;
  meteredConfigHouseCount: number;
}

export interface EstateUtilitiesSnapshot {
  scope?: 'current_period';
  period: string;
  billedCents: number;
  paidCents: number;
  outstandingCents: number;
  chargeCount?: number;
  pendingReadings: number;
  approvedReadings: number;
  rejectedReadings: number;
  byType?: {
    WATER: EstateUtilityTypeSummary;
    ELECTRICITY: EstateUtilityTypeSummary;
  };
  other?: {
    chargeType: string;
    billedCents: number;
    paidCents: number;
    outstandingCents: number;
    chargeCount: number;
  };
  ratesByType?: {
    WATER: EstateUtilityTypeSummary['latestRate'];
    ELECTRICITY: EstateUtilityTypeSummary['latestRate'];
  };
  readings: EstateUtilityReadingRow[];
  rates: Array<{
    _id: string;
    utilityType: string;
    rateMilliCentsPerUnit: number;
    effectiveFromPeriod: string;
    version: number;
  }>;
}

export interface EstateChargeBreakdownRow {
  chargeType: string;
  billedCents: number;
  paidCents: number;
  outstandingCents: number;
  chargeCount: number;
}

export interface EstateRecentPayment {
  _id: string;
  origin: string;
  status: string;
  amountCents: number;
  paymentDate: string;
  paymentReference: string | null;
  tenderMethod: string | null;
  houseId: string | null;
  houseNumber: string | null;
  tenantId: string | null;
  tenantName: string | null;
  period: string | null;
}

export interface EstateActivityRow {
  _id: string;
  action: string;
  resource: string | null;
  resourceId: string | null;
  description: string | null;
  metadata?: Record<string, string | number | boolean> | null;
  createdAt: string;
}

export interface EstateWorkspace {
  estate: Estate & {
    address?: string;
    currency?: string;
    defaultDueDay?: number;
    billingSmsMode?: 'MANUAL' | 'AUTO';
    billingSmsTemplateVersion?: string;
  };
  period: string;
  metrics: {
    houseCount: number;
    occupiedHouses: number;
    vacantHouses: number;
    unclassifiedHouses?: number;
    tenantCount: number;
    currentPeriodBilledCents: number;
    currentPeriodCollectedCents: number;
    currentPeriodOutstandingCents: number;
    openOutstandingCents: number;
    overdueOpenCents?: number;
    collectionRatePercent?: number | null;
    occupancyRatePercent?: number | null;
  };
  occupancy?: {
    activeHouses: number;
    occupiedHouses: number;
    vacantHouses: number;
    inactiveHouses: number;
    occupancyRatePercent: number | null;
  };
  collections?: {
    period: string;
    billedCents: number;
    collectedCents: number;
    outstandingCents: number;
    openOutstandingCents: number;
    overdueOpenCents: number;
    collectionRatePercent: number | null;
  };
  chargeBreakdown?: EstateChargeBreakdownRow[];
  byHouseType?: EstateHouseTypeRow[];
  inventory?: EstateInventory;
  tenants?: EstateTenantRow[];
  movements?: EstateMovement[];
  utilities?: EstateUtilitiesSnapshot;
  recentPayments?: EstateRecentPayment[];
  activity?: EstateActivityRow[];
  insights?: EstateInsight[];
}

export const estatesApi = {
  list: (clientId?: string) => apiClient.get<EstateWithMetrics[]>('/estates', clientId ? { clientId } : undefined),
  get: (id: string) => apiClient.get<Estate>(`/estates/${id}`),
  workspace: (id: string) => apiClient.get<EstateWorkspace>(`/estates/${id}/workspace`),
  create: (input: { name: string; address?: string; currency?: string; timezone?: string; defaultDueDay?: number }) =>
    apiClient.post<Estate>('/estates', input),
  update: (id: string, input: { name?: string; address?: string; defaultDueDay?: number; isActive?: boolean }) =>
    apiClient.patch<Estate>(`/estates/${id}`, input),
};

export function visibleTo(
  estates: EstateWithMetrics[],
  allowedEstateIds: string[] | undefined
): EstateWithMetrics[] {
  if (!allowedEstateIds || allowedEstateIds.length === 0) return estates;
  const allowed = new Set(allowedEstateIds);
  return estates.filter((e) => allowed.has(e._id));
}
