import { describe, expect, it } from 'vitest';
import { exportText } from './export-text';
import {
  arrearsCsv,
  bankingOperationsCsv,
  paymentsCsv,
  pendingReadingsCsv,
  recentPaymentsCsv,
  smsRecordsCsv,
  tenancyMovementsCsv,
  utilityChargesCsv,
  utilityRatesCsv,
} from './exports';
import {
  arrearsSheets,
  bankingOperationsSheets,
  paymentsSheets,
  pendingReadingsSheets,
  recentPaymentsSheets,
  smsRecordsSheets,
  tenancyMovementsSheets,
  utilityChargesSheets,
  utilityRatesSheets,
} from './xlsx-exports';
import type { UtilitiesReport } from '@/lib/api/reports';
import type { SmsReport } from '@/types/api';

const OID_A = '64b7f0a1c2d3e4f5a6b7c8d9';
const OID_B = '64b7f0a1c2d3e4f5a6b7c8da';
const OID_C = '64b7f0a1c2d3e4f5a6b7c8db';
const META = { period: '2026-12', scopeLabel: 'Estate scope' };
const HTML_NAME = '<b>Alice &amp; Sons</b><script>alert(1)</script>';

const arrearsRow = {
  estateId: OID_A,
  estateName: 'Demo Riverside Estate',
  tenantId: OID_B,
  tenant: HTML_NAME,
  houseId: OID_C,
  house: '<i>H01</i>',
  period: '2026-09',
  chargeType: 'RENT',
  dueCents: 1200000,
  paidCents: 0,
  balanceCents: 1200000,
  status: 'UNPAID' as const,
};

const paymentRow = {
  _id: OID_A,
  estateId: OID_B,
  estateName: '<b>Demo Estate</b>',
  houseId: OID_C,
  houseNumber: 'H01',
  tenantId: OID_B,
  tenantName: 'Alice &amp; Sons',
  tenancyId: OID_C,
  origin: 'MANUAL',
  tenderMethod: 'CASH',
  amountCents: 1200000,
  paymentDate: '2026-12-02T09:00:00.000Z',
  paymentReference: 'REF-1',
  period: '2026-12',
  status: 'CONFIRMED',
  evidenceReference: 'EVID-1',
};

const utilitiesReport: UtilitiesReport = {
  period: '2026-12',
  byUtilityType: {
    WATER: {
      utilityType: 'WATER', consumptionMilli: 12345, billedCents: 1100000, meteredBilledCents: 1100000,
      manualBilledCents: 0, adjustmentsCents: 0, paidCents: 100000, balanceCents: 1000000, chargeCount: 11, readingCount: 1,
    },
    ELECTRICITY: {
      utilityType: 'ELECTRICITY', consumptionMilli: 0, billedCents: 0, meteredBilledCents: 0,
      manualBilledCents: 0, adjustmentsCents: 0, paidCents: 0, balanceCents: 0, chargeCount: 0, readingCount: 1,
    },
  },
  totals: {
    billedCents: 1100000, adjustmentsCents: 0, paidCents: 100000, balanceCents: 1000000,
    waterConsumptionMilli: 12345, electricityConsumptionMilli: 0, chargeCount: 11, readingCount: 2,
    waterConsumptionUnits: 12.345, electricityConsumptionUnits: 0, pendingReadingCount: 2,
  },
  byEstate: [],
  houses: [{
    estateId: OID_A, estateName: '<b>Demo Estate</b>', houseId: OID_B, houseNumber: '<i>H01</i>',
    tenancyId: OID_C, utilityType: 'WATER', period: '2026-12', billingMethod: 'METERED',
    consumptionMilli: 12345, billedCents: 1100000, adjustmentsCents: 0, paidCents: 100000,
    balanceCents: 1000000, chargeId: OID_A,
  }],
  pendingReadings: [{
    id: OID_A, estateId: OID_B, estateName: 'Demo Estate', houseId: OID_C, houseNumber: 'H01',
    tenancyId: OID_B, utilityType: 'WATER', period: '2026-12', kind: 'OPENING',
    readingMilli: 89090, readingAt: null, createdAt: '2026-12-10T00:00:00.000Z',
  }],
  pendingReadingCount: 1,
  rates: [{
    id: OID_A, estateId: OID_B, estateName: 'Demo Estate', utilityType: 'WATER',
    rateCurrencyPerUnit: '50', rateMilliCentsPerUnit: 5000000, effectiveFromPeriod: '2026-12', version: 1,
  }],
  adjustmentCount: 0,
};

const smsReport: SmsReport = {
  sent: 1,
  failed: 0,
  pending: 0,
  unknown: 0,
  records: [{
    id: OID_A, estateId: OID_B, estateName: '<b>Demo Estate</b>', tenantId: OID_C, tenantName: 'Alice',
    houseId: OID_C, houseNumber: 'H01', type: 'STATEMENT', status: 'sent', period: '2026-12',
    createdAt: '2026-12-10T00:00:00.000Z', failureReason: '<i>none</i>',
  }],
};

const movements = {
  period: '2026-12', moveIns: 1, moveOuts: 0, netChange: 1, totalEvents: 1,
  rows: [{
    id: OID_A, type: 'MOVE_IN' as const, occurredAt: '2026-12-01T00:00:00.000Z', status: 'ACTIVE',
    estateId: OID_B, estateName: '<b>Demo Estate</b>', houseId: OID_C, houseNumber: 'H01',
    tenantId: OID_B, tenantName: 'Alice', closeReason: '<i>reason</i>',
  }],
};

const bankingReport = {
  period: '2026-12', startDate: '2026-12-01T00:00:00.000Z', endDate: '2026-12-31T23:59:59.000Z',
  visibility: 'ESTATE_SCOPED' as const,
  totals: { transactionCount: 1, totalCreditsCents: 100, totalDebitsCents: 0, unmatchedCount: 0, unmatchedCents: 0, accountCount: 0, connectionCount: 0 },
  byMatchStatus: {}, byProcessingState: {}, byEventType: {},
  byEstate: [{ estateId: OID_A, estateName: '<b>Demo Estate</b>', transactionCount: 1, creditsCents: 100, debitsCents: 0, unmatchedCount: 0 }],
  accounts: [], connections: [],
};

const ID_HEADERS = [
  'id', 'estate_id', 'tenant_id', 'house_id', 'tenancy_id', 'charge_id',
  'Payment ID', 'Charge ID', 'Reading ID', 'Rate ID', 'Message ID', 'Estate ID', 'Tenant ID', 'House ID', 'Tenancy ID',
];

describe('report export integrity', () => {
  it('strips HTML markup and decodes entities from exported text', () => {
    expect(exportText(HTML_NAME)).toBe('Alice & Sons');
    expect(exportText('&lt;b&gt;Bob&lt;/b&gt;')).toBe('Bob');
    expect(exportText('<script>x()</script>Carol')).toBe('Carol');
    expect(exportText(null)).toBeNull();
    expect(exportText('Plain name')).toBe('Plain name');
  });

  it('CSV builders never emit internal ObjectIds or HTML markup', () => {
    const csvOutputs = [
      arrearsCsv([arrearsRow]),
      recentPaymentsCsv([paymentRow]),
      paymentsCsv([paymentRow]),
      utilityChargesCsv(utilitiesReport),
      pendingReadingsCsv(utilitiesReport),
      utilityRatesCsv(utilitiesReport),
      tenancyMovementsCsv(movements),
      smsRecordsCsv(smsReport),
      bankingOperationsCsv(bankingReport),
    ];
    for (const csv of csvOutputs) {
      for (const oid of [OID_A, OID_B, OID_C]) expect(csv).not.toContain(oid);
      expect(csv).not.toMatch(/<(b|i|script|style)\b/i);
      expect(csv).not.toContain('&amp;');
      const header = csv.split('\r\n')[0]?.split(',') ?? [];
      for (const bad of ID_HEADERS) expect(header).not.toContain(bad);
    }
    expect(arrearsCsv([arrearsRow])).toContain('Alice & Sons');
    expect(arrearsCsv([arrearsRow])).not.toContain('&amp;');
    expect(paymentsCsv([paymentRow])).toContain('Demo Estate');
    expect(bankingOperationsCsv(bankingReport)).toContain('Demo Estate');
  });

  it('Excel column definitions contain no internal ID columns and use names', () => {
    const sheetDefs = [
      ...arrearsSheets([arrearsRow], META),
      ...recentPaymentsSheets([paymentRow], META),
      ...paymentsSheets([paymentRow], META),
      ...utilityChargesSheets(utilitiesReport, META),
      ...pendingReadingsSheets(utilitiesReport, META),
      ...utilityRatesSheets(utilitiesReport, META),
      ...tenancyMovementsSheets(movements, META),
      ...smsRecordsSheets(smsReport, META),
      ...bankingOperationsSheets(bankingReport, META),
    ];
    for (const sheet of sheetDefs) {
      const headers = sheet.columns.map((c) => c.header);
      for (const bad of ID_HEADERS) expect(headers).not.toContain(bad);
      for (const row of sheet.rows) {
        for (const col of sheet.columns) {
          const value = col.value(row as never);
          if (typeof value === 'string') {
            expect(value).not.toMatch(/^[a-f0-9]{24}$/i);
            expect(value).not.toMatch(/<\/?[a-z][^>]*>/i);
          }
        }
      }
    }
    const arrears = arrearsSheets([arrearsRow], META)[0]!;
    const estateCol = arrears.columns.find((c) => c.header === 'Estate')!;
    expect(estateCol.value(arrearsRow as never)).toBe('Demo Riverside Estate');
    const banking = bankingOperationsSheets(bankingReport, META)[0]!;
    const bankingEstate = banking.columns.find((c) => c.header === 'Estate')!;
    expect(bankingEstate.value(bankingReport.byEstate[0] as never)).toBe('Demo Estate');
  });

  it('preserves legitimate separate charge rows with identical identity keys', () => {
    const second = { ...arrearsRow, status: 'PARTIAL' as const, paidCents: 600000, balanceCents: 600000 };
    const csv = arrearsCsv([arrearsRow, second]);
    expect(csv.split('\r\n')).toHaveLength(3);
    const sheet = arrearsSheets([arrearsRow, second], META)[0]!;
    expect(sheet.rows).toHaveLength(2);
  });
});
