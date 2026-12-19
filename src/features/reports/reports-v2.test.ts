import { describe, expect, it } from 'vitest';
import {
  countEntries,
  rateDisplay,
  REPORT_TABS,
  reportTabsFor,
  resolveReportTab,
  utilitySections,
  utilitySliceFor,
} from './reports-v2';
import { toCsv } from './export-csv';
import type { UtilitiesReport } from '@/lib/api/reports';

const utilitiesReport: UtilitiesReport = {
  period: '2026-12',
  byUtilityType: {
    WATER: {
      utilityType: 'WATER', consumptionMilli: 12345, billedCents: 5000, meteredBilledCents: 5000,
      manualBilledCents: 0, adjustmentsCents: 0, paidCents: 2000, balanceCents: 3000, chargeCount: 1, readingCount: 1,
    },
    ELECTRICITY: {
      utilityType: 'ELECTRICITY', consumptionMilli: 9876, billedCents: 8000, meteredBilledCents: 0,
      manualBilledCents: 8000, adjustmentsCents: 500, paidCents: 0, balanceCents: 8500, chargeCount: 1, readingCount: 0,
    },
  },
  totals: {
    billedCents: 13000, adjustmentsCents: 500, paidCents: 2000, balanceCents: 11500,
    waterConsumptionMilli: 12345, electricityConsumptionMilli: 9876, chargeCount: 2, readingCount: 1,
  },
  byEstate: [], houses: [], pendingReadings: [], pendingReadingCount: 0, rates: [], adjustmentCount: 1,
};

describe('reports v2 helpers', () => {
  it('exposes all redesigned report tabs and locks product-gated tabs without hiding them', () => {
    expect(REPORT_TABS.map((t) => t.id)).toEqual([
      'overview', 'financial', 'arrears', 'occupancy', 'utilities', 'banking', 'mpesa', 'sms', 'exports',
    ]);
    const locked = reportTabsFor(() => false);
    expect(locked.find((t) => t.id === 'banking')?.locked).toBe(true);
    expect(locked.find((t) => t.id === 'mpesa')?.locked).toBe(true);
    expect(locked.find((t) => t.id === 'financial')?.locked).toBe(false);
    const unlocked = reportTabsFor(() => true);
    expect(unlocked.find((t) => t.id === 'banking')?.locked).toBe(false);
    expect(unlocked.find((t) => t.id === 'mpesa')?.locked).toBe(false);
  });

  it('resolves new and legacy tab hashes and rejects unknown ids', () => {
    expect(resolveReportTab('#financial')).toBe('financial');
    expect(resolveReportTab('utilities')).toBe('utilities');
    expect(resolveReportTab('#sms')).toBe('sms');
    expect(resolveReportTab('#rent-utilities')).toBe('financial');
    expect(resolveReportTab('#outstanding')).toBe('arrears');
    expect(resolveReportTab('#occupancy-movement')).toBe('occupancy');
    expect(resolveReportTab('#utilities-consumption')).toBe('utilities');
    expect(resolveReportTab('#operations')).toBe('banking');
    expect(resolveReportTab('#not-a-tab')).toBeNull();
    expect(resolveReportTab('')).toBeNull();
  });

  it('keeps water and electricity consumption separate with distinct units', () => {
    const sections = utilitySections(utilitiesReport);
    expect(sections).toHaveLength(2);
    const water = sections.find((s) => s.utilityType === 'WATER')!;
    const electricity = sections.find((s) => s.utilityType === 'ELECTRICITY')!;
    expect(water.unit).toBe('m³');
    expect(water.consumptionText).toBe('12.345');
    expect(electricity.unit).toBe('kWh');
    expect(electricity.consumptionText).toBe('9.876');
  });

  it('tolerates legacy array utility payloads and marks missing dimensions unavailable', () => {
    const legacy = {
      ...utilitiesReport,
      byUtilityType: [utilitySliceFor(utilitiesReport, 'WATER')!],
    } as unknown as UtilitiesReport;
    expect(utilitySliceFor(legacy, 'WATER')?.billedCents).toBe(5000);
    expect(utilitySliceFor(legacy, 'ELECTRICITY')).toBeUndefined();
    const sections = utilitySections(legacy);
    expect(sections.find((s) => s.utilityType === 'WATER')?.available).toBe(true);
    const electricity = sections.find((s) => s.utilityType === 'ELECTRICITY')!;
    expect(electricity.available).toBe(false);
    expect(electricity.consumptionText).toBe('Not available');
    const empty = utilitySections(undefined);
    expect(empty).toEqual([]);
  });

  it('uses backend rate strings without recalculating', () => {
    expect(rateDisplay({ rateCurrencyPerUnit: '4.5' })).toBe('KES 4.5');
    expect(rateDisplay({ rateMilliCentsPerUnit: 450000 })).toBe('KES 4.5');
    expect(rateDisplay({})).toBe('Not available');
  });

  it('sorts count maps deterministically', () => {
    expect(countEntries({ UNMATCHED: 2, MATCHED: 1 })).toEqual([['MATCHED', 1], ['UNMATCHED', 2]]);
    expect(countEntries(undefined)).toEqual([]);
  });

  it('exports backend values unchanged and leaves missing values empty', () => {
    const csv = toCsv(
      [{ header: 'Amount', value: (r) => r.amount }, { header: 'Note', value: (r) => r.note }],
      [{ amount: 0, note: 'a,b' }, { amount: null, note: undefined }]
    );
    expect(csv).toBe('Amount,Note\r\n0,"a,b"\r\n,');
  });
});
