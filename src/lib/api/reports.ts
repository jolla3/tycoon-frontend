// src/lib/api/reports.ts — routes/report.routes.js
import { apiClient } from './client';
import type { ArrearsRow, BankTransactionsReport, DashboardSummary, RentSummary, SmsReport } from '@/types/api';
import type { UtilityType } from './utilities';
import type { MpesaPostingState, MpesaSummary, MpesaVerificationState } from './mpesa-transactions';

export interface BilledVsPaidReport {
  period?: string;
  byChargeType?: Record<string, { billedCents: number; paidCents: number; balanceCents: number; adjustmentsCents?: number }>;
  total?: { billedCents: number; paidCents: number; balanceCents: number; adjustmentsCents?: number };
  adjustmentsCents?: number;
  previousArrearsCents?: number;
  previousArrearsByType?: Record<string, number>;
  totalOutstandingIncludingArrearsCents?: number;
  billedCents?: number;
  paidCents?: number;
  outstandingCents?: number;
  [key: string]: unknown;
}

export interface AmountComparison {
  available: boolean;
  currentCents: number | null;
  previousCents: number | null;
  deltaCents: number | null;
  deltaPercent: number | null;
  direction: 'up' | 'down' | 'flat' | null;
  higherIsBetter: boolean;
  reason?: string;
}

export interface RateComparison {
  available: boolean;
  currentPercent: number | null;
  previousPercent: number | null;
  deltaPoints: number | null;
  direction: 'up' | 'down' | 'flat' | null;
  higherIsBetter: boolean;
  reason?: string;
}

export interface DashboardComparisons {
  previousPeriod: string;
  basis: string;
  billedCents: AmountComparison;
  collectedCents: AmountComparison;
  openPeriodBalanceCents: AmountComparison;
  collectionRate: RateComparison;
  totalArrearsCents: AmountComparison;
  occupancyRate: RateComparison;
}

export interface DashboardTrendPoint {
  period: string;
  billedCents: number;
  collectedCents: number;
  adjustmentsCents: number;
  outstandingCents: number;
  chargeCount: number;
  collectionRatePercent: number | null;
}

export interface DashboardInsight {
  id: string;
  title: string;
  description: string;
  count: number;
  countLabel?: string | null;
  secondaryCount?: number | null;
  secondaryCountLabel?: string | null;
  amountCents?: number | null;
  reason: string;
  severity: 'critical' | 'warning' | 'info' | string;
  href: string;
  actionLabel: string;
  source: string;
  requiresProduct?: string | null;
}

export interface TenancyMovementRow {
  id: string;
  estateId?: string;
  estateName?: string | null;
  houseId?: string;
  houseNumber?: string | null;
  tenantId?: string;
  tenantName?: string | null;
  status?: string;
  closeReason?: string | null;
  type: 'MOVE_IN' | 'MOVE_OUT';
  occurredAt: string;
}

export interface TenancyMovements {
  period: string;
  moveIns: number;
  moveOuts: number;
  netChange: number;
  totalEvents: number;
  rows: TenancyMovementRow[];
}

export interface RecentActivityItem {
  id: string;
  kind: 'PAYMENT' | 'MOVE_IN' | 'MOVE_OUT' | string;
  label: string;
  occurredAt: string;
  amountCents: number | null;
  tenantName?: string | null;
  houseNumber?: string | null;
  estateName?: string | null;
  reference?: string | null;
  origin?: string | null;
  tenderMethod?: string | null;
}

export interface DashboardOperations {
  pendingUtilityReadings: number;
  utilityBilledCents: number | null;
  utilityBalanceCents: number | null;
  waterConsumptionMilli: number | null;
  electricityConsumptionMilli: number | null;
  unclassifiedHouses: number;
  tenancyMoveIns: number;
  tenancyMoveOuts: number;
  utilityChargeCount: number | null;
  utilityReadingCount: number | null;
}

export interface PaymentReportRow {
  _id: string;
  estateId?: string;
  estateName?: string | null;
  houseId?: string;
  houseNumber?: string | null;
  tenantId?: string;
  tenantName?: string | null;
  tenancyId?: string | null;
  origin?: string;
  tenderMethod?: string | null;
  amountCents: number;
  paymentDate: string;
  paymentReference?: string | null;
  period?: string | null;
  status?: string;
  evidenceReference?: string | null;
  recordedAt?: string | null;
}

export interface PortfolioSlice {
  estateId?: string;
  houseTypeId?: string | null;
  name: string;
  houses: number;
  occupied: number;
  vacant: number;
  tenants?: number;
  billedCents: number;
  collectedCents: number;
  outstandingCents?: number;
  adjustmentsCents?: number;
  occupancyRatePercent?: number | null;
  collectionRatePercent?: number | null;
}

export interface DashboardAlert {
  kind: string;
  count: number;
  label: string;
  href: string;
}

/** Extended dashboard payload (backward compatible with legacy fields). */
export interface PortfolioDashboard extends DashboardSummary {
  period?: string;
  portfolio?: {
    estateCount: number;
    houseCount: number;
    occupiedHouses: number;
    vacantHouses: number;
    occupancyRatePercent: number | null;
    tenantCount: number;
    houseTypeCount: number;
    unclassifiedHouses: number;
  };
  generatedAt?: string;
  scope?: {
    visibility: 'CLIENT_WIDE' | 'ESTATE' | 'ESTATE_RESTRICTED';
    estateId: string | null;
    estateCount: number;
  };
  previousPeriod?: {
    period: string;
    billedCents: number;
    collectedCents: number;
    outstandingCents: number;
    collectionRatePercent: number | null;
    chargeCount: number;
  };
  comparisons?: DashboardComparisons;
  trend?: DashboardTrendPoint[];
  rent: DashboardSummary['rent'] & {
    collectionRatePercent?: number | null;
    openPeriodBalanceCents?: number;
    adjustmentsCents?: number;
    totalOpenBalanceCents?: number;
    overdueOpenBalanceCents?: number;
    openChargeCount?: number;
    overdueChargeCount?: number;
  };
  bank: DashboardSummary['bank'] & { matched?: number; unmatchedAllTime?: number; unmatchedAmountCents?: number };
  sms: DashboardSummary['sms'] & Partial<SmsReport>;
  byEstate?: PortfolioSlice[];
  byHouseType?: PortfolioSlice[];
  alerts?: DashboardAlert[];
  insights?: DashboardInsight[];
  operations?: DashboardOperations;
  tenancyMovements?: TenancyMovements;
  recentActivity?: RecentActivityItem[];
  recentPayments?: Array<{
    _id: string;
    amountCents: number;
    paymentDate: string;
    houseId?: string;
    tenantId?: string;
    paymentReference?: string;
    period?: string;
    origin?: string;
    tenderMethod?: string | null;
    estateId?: string;
    estateName?: string | null;
    houseNumber?: string | null;
    tenantName?: string | null;
  }>;
  tenantsWithOutstandingCount?: number;
}

export interface ManagementReport extends PortfolioDashboard {
  arrears?: ArrearsRow[];
  billedVsPaid?: BilledVsPaidReport;
  utilities?: UtilitiesReport;
  mpesa?: (MpesaSummary & { unavailable?: boolean; reason?: string }) | null;
  banking?: BankingOperationalReport | null;
  entitledSections?: { banking: boolean; mpesa: boolean };
  statementSummary?: {
    billableChargeCount: number;
    persistedStatementCount: number;
    utilityPreview: UtilitiesReport['totals'];
  };
}

export interface UtilityConsumptionSlice {
  utilityType: UtilityType;
  consumptionMilli: number;
  consumptionUnits?: number;
  billedCents: number;
  meteredBilledCents: number;
  manualBilledCents: number;
  adjustmentsCents: number;
  paidCents: number;
  balanceCents: number;
  chargeCount: number;
  readingCount: number;
}

export interface UtilitiesReport {
  period: string;
  /** Backend canonical shape is a keyed map; older/cached payloads may be an array. */
  byUtilityType: Record<UtilityType, UtilityConsumptionSlice> | UtilityConsumptionSlice[];
  totals: {
    billedCents: number;
    adjustmentsCents: number;
    paidCents: number;
    balanceCents: number;
    waterConsumptionMilli: number;
    electricityConsumptionMilli: number;
    waterConsumptionUnits?: number;
    electricityConsumptionUnits?: number;
    chargeCount: number;
    readingCount: number;
    pendingReadingCount?: number;
  };
  byEstate: Array<{
    estateId: string;
    estateName?: string | null;
    WATER: { consumptionMilli: number; billedCents: number; balanceCents: number };
    ELECTRICITY: { consumptionMilli: number; billedCents: number; balanceCents: number };
  }>;
  houses: Array<{
    estateId: string;
    estateName?: string | null;
    houseId: string;
    houseNumber?: string | null;
    tenancyId: string | null;
    utilityType: UtilityType;
    period: string;
    billingMethod: string;
    billedCents: number;
    adjustmentsCents: number;
    paidCents: number;
    balanceCents: number;
    chargeId: string;
    consumptionMilli: number;
  }>;
  pendingReadings: Array<{
    id: string;
    estateId: string;
    estateName?: string | null;
    houseId: string;
    houseNumber?: string | null;
    tenancyId: string | null;
    utilityType: UtilityType;
    period: string;
    kind: string;
    readingMilli: number;
    readingAt: string | null;
    createdAt: string;
  }>;
  pendingReadingCount: number;
  rates: Array<{
    id: string;
    estateId: string;
    estateName?: string | null;
    utilityType: UtilityType;
    rateMilliCentsPerUnit: number;
    rateCurrencyPerUnit: string;
    effectiveFromPeriod: string;
    version: number;
  }>;
  adjustmentCount: number;
}

export interface MpesaOperationalReport extends MpesaSummary {
  period: string;
  startDate: string;
  endDate: string;
  operational: {
    providerObserved: MpesaSummary['providerObserved'];
    states: MpesaSummary['states'];
    verification: Record<MpesaVerificationState, { count: number; amountCents: number }>;
    posted: MpesaSummary['posted'];
    pendingReviewCount: number;
  };
}

export interface BankingOperationalReport {
  period: string;
  startDate: string;
  endDate: string;
  visibility: 'CLIENT_WIDE' | 'ESTATE_SCOPED';
  totals: {
    transactionCount: number;
    totalCreditsCents: number;
    totalDebitsCents: number;
    unmatchedCount: number;
    unmatchedCents: number;
    accountCount: number;
    connectionCount: number;
  };
  byMatchStatus: Record<string, number>;
  byProcessingState: Record<MpesaPostingState | string, number>;
  byEventType: Record<string, number>;
  byEstate: Array<{
    estateId: string;
    estateName?: string | null;
    transactionCount: number;
    creditsCents: number;
    debitsCents: number;
    unmatchedCount: number;
  }>;
  accounts: Array<{
    id: string;
    estateId: string;
    provider: string;
    accountName: string;
    currency: string;
    connectionStatus: string;
    validationStatus: string;
    entitlements: Record<string, boolean>;
    sync: Record<string, unknown> | null;
    lastSyncedAt: string | null;
  }>;
  connections: Array<{
    id: string;
    estateId: string | null;
    provider: string;
    displayName: string | null;
    status: string;
    lastAuthAt: string | null;
    lastSyncAt: string | null;
  }>;
}

export interface ReportScopeParams {
  period?: string;
  estateId?: string;
}

export const reportsApi = {
  dashboard: (period?: string, estateId?: string) =>
    apiClient.get<PortfolioDashboard>('/reports/dashboard', { period, estateId }),
  management: (period?: string, estateId?: string) =>
    apiClient.get<ManagementReport>('/reports/management', { period, estateId }),
  monthly: (period?: string, estateId?: string) =>
    apiClient.get<RentSummary>('/reports/monthly', { period, estateId }),
  arrears: (period?: string, estateId?: string) =>
    apiClient.get<ArrearsRow[]>('/reports/arrears', { period, estateId }),
  payments: (query: { limit?: number; period?: string; estateId?: string } = {}) =>
    apiClient.get<PaymentReportRow[]>('/reports/payments', {
      limit: query.limit,
      period: query.period,
      estateId: query.estateId,
    }),
  bankTransactions: (period?: string, estateId?: string) =>
    apiClient.get<BankTransactionsReport>('/reports/bank-transactions', { period, estateId }),
  sms: (period?: string, estateId?: string) =>
    apiClient.get<SmsReport>('/reports/sms', { period, estateId }),
  billedVsPaid: (period?: string, estateId?: string) =>
    apiClient.get<BilledVsPaidReport>('/reports/billed-vs-paid', { period, estateId }),
  utilities: (period?: string, estateId?: string) =>
    apiClient.get<UtilitiesReport>('/reports/utilities', { period, estateId }),
  mpesa: (period?: string, estateId?: string) =>
    apiClient.get<MpesaOperationalReport>('/reports/mpesa', { period, estateId }),
  banking: (period?: string, estateId?: string) =>
    apiClient.get<BankingOperationalReport>('/reports/banking', { period, estateId }),
};
