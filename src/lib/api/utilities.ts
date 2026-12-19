// src/lib/api/utilities.ts — V2 utility readings, effective-dated rates,
// metered/manual utility billing preview/finalize (billingWorkflow.routes.js).
//
// All financial arithmetic is server-side. The frontend sends exact decimal
// strings (readings up to 3 dp, rates up to 5 dp) and displays server values.
import { apiClient, type QueryValue } from './client';
import type { BillingMethod } from './house-types';

export type UtilityType = 'WATER' | 'ELECTRICITY';
export type ReadingKind = 'REGULAR' | 'CLOSING' | 'OPENING' | 'RESET' | 'CORRECTION';
export type ReadingStatus = 'RECORDED' | 'APPROVED' | 'REJECTED' | 'SUPERSEDED';
export type BaselineReason = 'INITIAL' | 'METER_REPLACED' | 'MOVE_IN' | 'CORRECTION';

export interface UtilityReading {
  _id: string;
  clientId: string;
  estateId: string;
  houseId: string;
  utilityType: UtilityType;
  tenancyId: string;
  period: string;
  kind: ReadingKind;
  status: ReadingStatus;
  readingMilli: number;
  previousReadingMilli: number | null;
  consumptionMilli: number | null;
  baselineReason: BaselineReason | null;
  readingAt: string | null;
  note?: string;
  reason?: string;
  supersedesId?: string | null;
  supersededById?: string | null;
  idempotencyKey?: string | null;
  recordedBy?: string | null;
  approvedBy?: string | null;
  approvedAt?: string | null;
  rejectedBy?: string | null;
  rejectedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ReadingListQuery {
  estateId?: string;
  houseId?: string;
  tenancyId?: string;
  period?: string;
  utilityType?: UtilityType;
  status?: ReadingStatus;
}

export interface CaptureReadingInput {
  utilityType: UtilityType;
  period: string;
  tenancyId?: string;
  /** Non-negative decimal string with at most 3 decimal places. */
  reading?: string;
  readingMilli?: number;
  previousReading?: string;
  previousReadingMilli?: number;
  kind?: 'REGULAR' | 'CLOSING' | 'OPENING' | 'RESET';
  baselineReason?: BaselineReason;
  readingAt?: string;
  note?: string;
  idempotencyKey?: string;
}

export interface CaptureReadingResult {
  reading: UtilityReading;
  reused: boolean;
}

export interface CorrectReadingInput {
  reading?: string;
  readingMilli?: number;
  previousReading?: string;
  previousReadingMilli?: number;
  readingAt?: string;
  note?: string;
  reason?: string;
  idempotencyKey?: string;
}

export interface RejectReadingInput {
  reason?: string;
}

export interface UtilityRate {
  _id: string;
  clientId: string;
  estateId: string;
  utilityType: UtilityType;
  /** milli-cents per unit: KES 4.50 => 450000 */
  rateMilliCentsPerUnit: number;
  effectiveFromPeriod: string;
  version: number;
  authorId?: string | null;
  note?: string;
  createdAt: string;
}

export interface UtilityRateListQuery {
  estateId?: string;
  utilityType?: UtilityType;
}

export interface UtilityRateInput {
  estateId: string;
  utilityType: UtilityType;
  /** Non-negative decimal string with at most 5 decimal places (currency per unit). */
  rate?: string;
  rateMilliCentsPerUnit?: number;
  effectiveFromPeriod: string;
  note?: string;
}

export interface UtilityBillingScopeInput {
  estateId: string;
  period?: string;
}

export interface UtilityPreviewLine {
  estateId: string;
  houseId: string;
  houseNumber: string;
  tenancyId: string;
  tenantId?: string | null;
  period: string;
  utilityType: UtilityType;
  billingMethod: BillingMethod;
  unitLabel: string | null;
  readingId?: string | null;
  readingKind?: ReadingKind | null;
  readingMilli?: number | null;
  previousReadingMilli?: number | null;
  consumptionMilli?: number | null;
  consumptionUnits?: number | null;
  rateId?: string | null;
  rateMilliCentsPerUnit?: number | null;
  rateCurrencyPerUnit?: string | null;
  rateEffectiveFromPeriod?: string | null;
  rateVersion?: number | null;
  description?: string | null;
  amountDueCents?: number | null;
  chargeCents?: number | null;
  alreadyBilled?: boolean;
  existingChargeId?: string | null;
  conflict?: { code: string; chargeId?: string; billingMethod?: string } | null;
  chargeable: boolean;
  requiresManualCharge: boolean;
}

export interface UtilityPreviewResult {
  estateId: string;
  estateName: string;
  defaultDueDay: number;
  period: string;
  lines: UtilityPreviewLine[];
  totals: {
    lineCount: number;
    chargeableCents: number;
    fixedCents: number;
    fixedLineCount: number;
    manualLineCount: number;
    waterConsumptionMilli: number;
    waterConsumptionUnits: number;
    electricityConsumptionMilli: number;
    electricityConsumptionUnits: number;
    conflictCount: number;
    missingReadingCount: number;
    missingRateCount: number;
  };
  conflicts: Array<Record<string, unknown> & { code?: string; chargeId?: string; billingMethod?: string }>;
  missingReadings: Array<Record<string, unknown>>;
  missingRates: Array<Record<string, unknown>>;
}

export interface UtilityFinalizeResult {
  estateId: string;
  period: string;
  created: number;
  reused: number;
  createdChargeIds: string[];
  reusedChargeIds: string[];
  conflicts: Array<Record<string, unknown>>;
  statements: Array<{ id: string; tenancyId: string; revision: number }>;
  totals: UtilityPreviewResult['totals'];
}

export interface ManualUtilityChargeInput {
  utilityType: UtilityType;
  period?: string;
  tenancyId?: string;
  amountCents: number;
  description?: string;
  note?: string;
  dueDate?: string;
  idempotencyKey: string;
}

export interface UtilityChargeRecord {
  _id: string;
  id?: string;
  clientId: string;
  estateId: string;
  houseId: string;
  tenancyId?: string;
  chargeType: string;
  period: string;
  amountDueCents: number;
  amountPaidCents?: number;
  balanceCents?: number;
  status?: string;
  billingMethod?: BillingMethod;
  utilityType?: UtilityType;
  unitLabel?: string | null;
  description?: string;
}

export interface ManualUtilityChargeResult {
  charge: UtilityChargeRecord;
  statement: { id: string; revision: number } | null;
  reused: boolean;
}

const q = (query: object) => query as Record<string, QueryValue>;

export const utilitiesApi = {
  listReadings: (query: ReadingListQuery = {}) =>
    apiClient.get<UtilityReading[]>('/readings', q(query)),
  listHouseReadings: (houseId: string, query: Omit<ReadingListQuery, 'houseId'> = {}) =>
    apiClient.get<UtilityReading[]>(`/houses/${houseId}/readings`, q(query)),
  captureReading: (houseId: string, input: CaptureReadingInput) =>
    apiClient.post<CaptureReadingResult>(`/houses/${houseId}/readings`, input),
  approveReading: (readingId: string) =>
    apiClient.post<UtilityReading>(`/readings/${readingId}/approve`, {}),
  rejectReading: (readingId: string, input: RejectReadingInput = {}) =>
    apiClient.post<UtilityReading>(`/readings/${readingId}/reject`, input),
  correctReading: (readingId: string, input: CorrectReadingInput) =>
    apiClient.post<UtilityReading>(`/readings/${readingId}/correct`, input),

  listRates: (query: UtilityRateListQuery = {}) =>
    apiClient.get<UtilityRate[]>('/utility-rates', q(query)),
  createRate: (input: UtilityRateInput) =>
    apiClient.post<UtilityRate>('/utility-rates', input),
  updateRate: (id: string, input: Partial<UtilityRateInput> & { rate?: string; rateMilliCentsPerUnit?: number }) =>
    apiClient.put<UtilityRate>(`/utility-rates/${id}`, input),

  preview: (input: UtilityBillingScopeInput) =>
    apiClient.post<UtilityPreviewResult>('/billing/utilities/preview', input),
  finalize: (input: UtilityBillingScopeInput) =>
    apiClient.post<UtilityFinalizeResult>('/billing/utilities/finalize', input),
  createManualCharge: (houseId: string, input: ManualUtilityChargeInput, idempotencyKey?: string) =>
    apiClient.post<ManualUtilityChargeResult>(`/houses/${houseId}/manual-utility-charges`, input, undefined, idempotencyKey ? { idempotencyKey } : undefined),
};
