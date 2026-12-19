// Reports V2 tab structure/gating and utility presentation helpers.
// Water (m³) and electricity (kWh) consumptions are separate dimensions and
// must never be added together.
import type { SubscriptionProduct } from '@/lib/api/subscription';
import type { UtilitiesReport, UtilityConsumptionSlice } from '@/lib/api/reports';
import type { UtilityType } from '@/lib/api/utilities';
import { formatMilliFixed, formatRatePerUnit, utilityUnit } from '@/features/utilities/utility-format';
import { UNAVAILABLE } from '@/lib/formatting/currency';

export type ReportTabId =
  | 'overview'
  | 'financial'
  | 'arrears'
  | 'occupancy'
  | 'utilities'
  | 'banking'
  | 'mpesa'
  | 'sms'
  | 'exports';

export interface ReportTabDef {
  id: ReportTabId;
  label: string;
  requiresProduct?: SubscriptionProduct;
  locked?: boolean;
}

export const REPORT_TABS: ReportTabDef[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'financial', label: 'Financial performance' },
  { id: 'arrears', label: 'Rent & arrears' },
  { id: 'occupancy', label: 'Occupancy & tenancy' },
  { id: 'utilities', label: 'Utilities' },
  { id: 'banking', label: 'Banking', requiresProduct: 'BANKING' },
  { id: 'mpesa', label: 'M-PESA', requiresProduct: 'MPESA' },
  { id: 'sms', label: 'SMS & notifications' },
  { id: 'exports', label: 'Exports' },
];

export function reportTabsFor(canUseProduct: (product: SubscriptionProduct) => boolean): ReportTabDef[] {
  return REPORT_TABS.map((tab) => ({
    ...tab,
    locked: tab.requiresProduct ? !canUseProduct(tab.requiresProduct) : false,
  }));
}

export function resolveReportTab(hashOrId: string | null | undefined): ReportTabId | null {
  if (!hashOrId) return null;
  const normalized = hashOrId.replace(/^#/, '').trim();
  const aliases: Record<string, ReportTabId> = {
    'rent-utilities': 'financial',
    outstanding: 'arrears',
    'occupancy-movement': 'occupancy',
    'utilities-consumption': 'utilities',
    operations: 'banking',
  };
  const candidate = aliases[normalized] || normalized;
  return REPORT_TABS.some((tab) => tab.id === candidate) ? (candidate as ReportTabId) : null;
}

export function operationsEntitlements(canUseProduct: (product: SubscriptionProduct) => boolean): {
  banking: boolean;
  mpesa: boolean;
} {
  return { banking: canUseProduct('BANKING'), mpesa: canUseProduct('MPESA') };
}

export interface UtilityConsumptionSection {
  utilityType: UtilityType;
  unit: string;
  available: boolean;
  readingCount: number;
  chargeCount: number;
  consumptionMilli: number;
  consumptionText: string;
  billedCents: number;
  meteredBilledCents: number;
  manualBilledCents: number;
  adjustmentsCents: number;
  paidCents: number;
  balanceCents: number;
}

/** Accepts the canonical keyed map and tolerates legacy/cached array payloads. */
export function utilitySliceFor(
  report: UtilitiesReport | undefined,
  utilityType: UtilityType
): UtilityConsumptionSlice | undefined {
  const scoped = report?.byUtilityType;
  if (!scoped) return undefined;
  if (Array.isArray(scoped)) return scoped.find((slice) => slice?.utilityType === utilityType);
  return scoped[utilityType];
}

/** Always returns two separate sections; consumption is never combined across units. */
export function utilitySections(report: UtilitiesReport | undefined): UtilityConsumptionSection[] {
  if (!report) return [];
  return (['WATER', 'ELECTRICITY'] as const).map((type) => {
    const slice = utilitySliceFor(report, type);
    if (!slice) {
      return {
        utilityType: type,
        unit: utilityUnit(type),
        available: false,
        readingCount: 0,
        chargeCount: 0,
        consumptionMilli: 0,
        consumptionText: UNAVAILABLE,
        billedCents: 0,
        meteredBilledCents: 0,
        manualBilledCents: 0,
        adjustmentsCents: 0,
        paidCents: 0,
        balanceCents: 0,
      };
    }
    return {
      utilityType: type,
      unit: utilityUnit(type),
      available: true,
      readingCount: slice.readingCount,
      chargeCount: slice.chargeCount,
      consumptionMilli: slice.consumptionMilli,
      consumptionText: formatMilliFixed(slice.consumptionMilli),
      billedCents: slice.billedCents,
      meteredBilledCents: slice.meteredBilledCents,
      manualBilledCents: slice.manualBilledCents,
      adjustmentsCents: slice.adjustmentsCents,
      paidCents: slice.paidCents,
      balanceCents: slice.balanceCents,
    };
  });
}

export function rateDisplay(rate: { rateCurrencyPerUnit?: string | null; rateMilliCentsPerUnit?: number | null }): string {
  if (rate.rateCurrencyPerUnit) return `KES ${rate.rateCurrencyPerUnit}`;
  if (typeof rate.rateMilliCentsPerUnit === 'number') return formatRatePerUnit(rate.rateMilliCentsPerUnit);
  return UNAVAILABLE;
}

export function countEntries(record: Record<string, number> | null | undefined): Array<[string, number]> {
  return Object.entries(record ?? {}).sort((a, b) => a[0].localeCompare(b[0]));
}
