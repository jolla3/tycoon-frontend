// Excel (.xlsx) workbook definitions for Reports V2 exports.
//
// Every row is serialized from the same backend endpoints that feed the report
// tabs; no totals are recalculated in the browser. Totals rows appear only when
// the backend returned an authoritative total for that slice. Missing values
// remain empty rather than being coerced to zero.
import type { ArrearsRow, SmsReport } from '@/types/api';
import type {
  BankingOperationalReport,
  ManagementReport,
  MpesaOperationalReport,
  PaymentReportRow,
  TenancyMovements,
  UtilitiesReport,
} from '@/lib/api/reports';
import type { UtilityType } from '@/lib/api/utilities';
import { summaryRows } from '@/features/mpesa/summary-view';
import { exportText } from './export-text';
import { utilitySliceFor } from './reports-v2';
import { buildXlsxWorkbook, type XlsxSheet } from '@/lib/export/xlsx';

export interface ExportMeta {
  period: string;
  scopeLabel: string;
}

const money = (cents: number | null | undefined): number | null =>
  typeof cents === 'number' && Number.isFinite(cents) ? cents / 100 : null;
const integer = (value: number | null | undefined): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;
const decimal = (value: number | null | undefined): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

const BASE_NOTE =
  'Source of truth: backend reporting endpoints. The frontend only serializes returned rows; amounts are shown in KES (converted from integer cents) and missing values remain blank.';

function metaTitle(title: string, meta: ExportMeta, source: string, subtitle?: string): Pick<XlsxSheet<never>, 'name' | 'title' | 'subtitle' | 'scope' | 'notes'> {
  return {
    name: title,
    title,
    subtitle,
    scope: `Period ${meta.period} · Scope: ${meta.scopeLabel} · Source: ${source}`,
    notes: [BASE_NOTE],
  };
}

export function arrearsSheets(rows: ArrearsRow[], meta: ExportMeta): XlsxSheet<ArrearsRow>[] {
  return [
    {
      ...metaTitle('Open charge balances', meta, '/reports/management (arrears)', 'Charge-level arrears'),
      columns: [
        { header: 'Estate', width: 22, value: (r) => exportText(r.estateName) },
        { header: 'Tenant', width: 24, value: (r) => exportText(r.tenant) },
        { header: 'House', width: 12, value: (r) => exportText(r.house) },
        { header: 'Period', width: 10, value: (r) => r.period },
        { header: 'Charge type', width: 13, value: (r) => r.chargeType },
        { header: 'Due (KES)', width: 14, type: 'currency', value: (r) => money(r.dueCents) },
        { header: 'Paid (KES)', width: 14, type: 'currency', value: (r) => money(r.paidCents) },
        { header: 'Balance (KES)', width: 14, type: 'currency', value: (r) => money(r.balanceCents) },
        { header: 'Status', width: 11, value: (r) => r.status },
      ],
      rows,
      emptyMessage: 'No open charge balances were returned for this scope and period.',
    },
  ];
}

export function recentPaymentsSheets(
  rows: NonNullable<ManagementReport['recentPayments']>,
  meta: ExportMeta
): XlsxSheet<NonNullable<ManagementReport['recentPayments']>[number]>[] {
  return [
    {
      ...metaTitle('Recent payments', meta, '/reports/management (recentPayments)', 'Confirmed payment rows'),
      columns: [
        { header: 'Payment date', width: 14, type: 'date', value: (p) => p.paymentDate },
        { header: 'Amount (KES)', width: 14, type: 'currency', value: (p) => money(p.amountCents) },
        { header: 'Period', width: 10, value: (p) => p.period },
        { header: 'Reference', width: 22, value: (p) => exportText(p.paymentReference) },
        { header: 'Origin', width: 10, value: (p) => p.origin },
        { header: 'Tender method', width: 15, value: (p) => p.tenderMethod },
        { header: 'Estate', width: 22, value: (p) => exportText(p.estateName) },
        { header: 'House', width: 12, value: (p) => exportText(p.houseNumber) },
        { header: 'Tenant', width: 24, value: (p) => exportText(p.tenantName) },
      ],
      rows,
      emptyMessage: 'No recent payments were returned for this scope and period.',
    },
  ];
}

export function paymentsSheets(rows: PaymentReportRow[], meta: ExportMeta): XlsxSheet<PaymentReportRow>[] {
  return [
    {
      ...metaTitle('Confirmed payments', meta, '/reports/payments', 'Confirmed payments dated in the period'),
      columns: [
        { header: 'Payment date', width: 14, type: 'date', value: (p) => p.paymentDate },
        { header: 'Amount (KES)', width: 14, type: 'currency', value: (p) => money(p.amountCents) },
        { header: 'Period', width: 10, value: (p) => p.period },
        { header: 'Origin', width: 10, value: (p) => p.origin },
        { header: 'Tender method', width: 15, value: (p) => p.tenderMethod },
        { header: 'Status', width: 12, value: (p) => p.status },
        { header: 'Reference', width: 22, value: (p) => exportText(p.paymentReference) },
        { header: 'Evidence reference', width: 22, value: (p) => exportText(p.evidenceReference) },
        { header: 'Estate', width: 22, value: (p) => exportText(p.estateName) },
        { header: 'House', width: 12, value: (p) => exportText(p.houseNumber) },
        { header: 'Tenant', width: 24, value: (p) => exportText(p.tenantName) },
      ],
      rows,
      emptyMessage: 'No confirmed payments were returned for this scope and period.',
    },
  ];
}

export function utilitySummarySheets(report: UtilitiesReport, meta: ExportMeta): XlsxSheet<{ type: UtilityType; slice: NonNullable<ReturnType<typeof utilitySliceFor>> }>[] {
  const rows = (['WATER', 'ELECTRICITY'] as UtilityType[]).flatMap((type) => {
    const slice = utilitySliceFor(report, type);
    return slice ? [{ type, slice }] : [];
  });
  const hasTotals = typeof report.totals?.billedCents === 'number' || typeof report.totals?.paidCents === 'number';
  return [
    {
      ...metaTitle('Utility summary', meta, '/reports/utilities (byUtilityType)', 'Water and electricity remain separate units'),
      columns: [
        { header: 'Utility type', width: 13, value: (r) => r.type },
        { header: 'Consumption (milli-units)', width: 22, type: 'integer', value: (r) => integer(r.slice.consumptionMilli) },
        { header: 'Consumption (units)', width: 18, type: 'number', value: (r) => decimal(r.slice.consumptionUnits) },
        { header: 'Billed (KES)', width: 15, type: 'currency', value: (r) => money(r.slice.billedCents) },
        { header: 'Metered billed (KES)', width: 18, type: 'currency', value: (r) => money(r.slice.meteredBilledCents) },
        { header: 'Manual billed (KES)', width: 18, type: 'currency', value: (r) => money(r.slice.manualBilledCents) },
        { header: 'Adjustments (KES)', width: 17, type: 'currency', value: (r) => money(r.slice.adjustmentsCents) },
        { header: 'Paid (KES)', width: 15, type: 'currency', value: (r) => money(r.slice.paidCents) },
        { header: 'Balance (KES)', width: 15, type: 'currency', value: (r) => money(r.slice.balanceCents) },
        { header: 'Charge count', width: 13, type: 'integer', value: (r) => integer(r.slice.chargeCount) },
        { header: 'Reading count', width: 13, type: 'integer', value: (r) => integer(r.slice.readingCount) },
      ],
      rows,
      totals: hasTotals
        ? [{
            label: 'Backend totals (water + electricity money only)',
            cells: [
              { column: 3, value: money(report.totals.billedCents), type: 'currency' },
              { column: 7, value: money(report.totals.paidCents), type: 'currency' },
              { column: 8, value: money(report.totals.balanceCents), type: 'currency' },
              { column: 9, value: integer(report.totals.chargeCount), type: 'integer' },
              { column: 10, value: integer(report.totals.readingCount), type: 'integer' },
            ],
          }]
        : undefined,
      notes: [
        BASE_NOTE,
        'Consumption is never added across water (m³) and electricity (kWh); the backend total row covers money and count columns only.',
      ],
      emptyMessage: 'No utility type totals were returned for this scope and period.',
    },
  ];
}

export function utilityChargesSheets(report: UtilitiesReport, meta: ExportMeta): XlsxSheet<UtilitiesReport['houses'][number]>[] {
  return [
    {
      ...metaTitle('Utility charge rows', meta, '/reports/utilities (houses)', 'Charge-level utility rows'),
      columns: [
        { header: 'Estate', width: 22, value: (r) => exportText(r.estateName) },
        { header: 'House', width: 12, value: (r) => exportText(r.houseNumber) },
        { header: 'Utility type', width: 13, value: (r) => r.utilityType },
        { header: 'Period', width: 10, value: (r) => r.period },
        { header: 'Billing method', width: 14, value: (r) => r.billingMethod },
        { header: 'Consumption (milli-units)', width: 22, type: 'integer', value: (r) => integer(r.consumptionMilli) },
        { header: 'Billed (KES)', width: 15, type: 'currency', value: (r) => money(r.billedCents) },
        { header: 'Adjustments (KES)', width: 17, type: 'currency', value: (r) => money(r.adjustmentsCents) },
        { header: 'Paid (KES)', width: 14, type: 'currency', value: (r) => money(r.paidCents) },
        { header: 'Balance (KES)', width: 15, type: 'currency', value: (r) => money(r.balanceCents) },
      ],
      rows: report.houses ?? [],
      emptyMessage: 'No utility charges were returned for this scope and period.',
    },
  ];
}

export function pendingReadingsSheets(report: UtilitiesReport, meta: ExportMeta): XlsxSheet<UtilitiesReport['pendingReadings'][number]>[] {
  return [
    {
      ...metaTitle('Pending readings', meta, '/reports/utilities (pendingReadings)', 'Recorded readings awaiting approval'),
      columns: [
        { header: 'Estate', width: 22, value: (r) => exportText(r.estateName) },
        { header: 'House', width: 12, value: (r) => exportText(r.houseNumber) },
        { header: 'Utility type', width: 13, value: (r) => r.utilityType },
        { header: 'Period', width: 10, value: (r) => r.period },
        { header: 'Kind', width: 10, value: (r) => r.kind },
        { header: 'Reading (milli-units)', width: 20, type: 'integer', value: (r) => integer(r.readingMilli) },
        { header: 'Reading at', width: 16, type: 'datetime', value: (r) => r.readingAt },
        { header: 'Created at', width: 16, type: 'datetime', value: (r) => r.createdAt },
      ],
      rows: report.pendingReadings ?? [],
      emptyMessage: 'No readings are awaiting approval for this scope and period.',
    },
  ];
}

export function utilityRatesSheets(report: UtilitiesReport, meta: ExportMeta): XlsxSheet<UtilitiesReport['rates'][number]>[] {
  return [
    {
      ...metaTitle('Utility rates', meta, '/reports/utilities (rates)', 'Effective-dated rate versions'),
      columns: [
        { header: 'Estate', width: 22, value: (r) => exportText(r.estateName) },
        { header: 'Utility type', width: 13, value: (r) => r.utilityType },
        { header: 'Rate (currency per unit)', width: 20, value: (r) => r.rateCurrencyPerUnit },
        { header: 'Rate (milli-cents per unit)', width: 24, type: 'integer', value: (r) => integer(r.rateMilliCentsPerUnit) },
        { header: 'Effective from period', width: 20, value: (r) => r.effectiveFromPeriod },
        { header: 'Version', width: 10, type: 'integer', value: (r) => integer(r.version) },
      ],
      rows: report.rates ?? [],
      emptyMessage: 'No utility rates were returned for this scope.',
    },
  ];
}

export function tenancyMovementsSheets(movements: TenancyMovements, meta: ExportMeta): XlsxSheet<TenancyMovements['rows'][number]>[] {
  return [
    {
      ...metaTitle('Tenancy movements', meta, '/reports/management (tenancyMovements)', 'Move-ins and move-outs for the period'),
      columns: [
        { header: 'Movement', width: 13, value: (r) => r.type },
        { header: 'Occurred at', width: 16, type: 'datetime', value: (r) => r.occurredAt },
        { header: 'Status', width: 12, value: (r) => r.status },
        { header: 'Estate', width: 22, value: (r) => exportText(r.estateName) },
        { header: 'House', width: 12, value: (r) => exportText(r.houseNumber) },
        { header: 'Tenant', width: 24, value: (r) => exportText(r.tenantName) },
        { header: 'Close reason', width: 16, value: (r) => exportText(r.closeReason) },
      ],
      rows: movements.rows ?? [],
      emptyMessage: `No tenancy movements were returned for ${movements.period || meta.period}.`,
    },
  ];
}

export function smsRecordsSheets(report: SmsReport, meta: ExportMeta): XlsxSheet<NonNullable<SmsReport['records']>[number]>[] {
  return [
    {
      ...metaTitle('SMS message records', meta, '/reports/sms (records)', 'Latest message records'),
      columns: [
        { header: 'Created at', width: 16, type: 'datetime', value: (r) => r.createdAt },
        { header: 'Sent at', width: 16, type: 'datetime', value: (r) => r.sentAt },
        { header: 'Status', width: 11, value: (r) => r.status },
        { header: 'Type', width: 22, value: (r) => r.type },
        { header: 'Template version', width: 20, value: (r) => r.templateVersion },
        { header: 'Period', width: 10, value: (r) => r.period },
        { header: 'Delivery mode', width: 14, value: (r) => r.deliveryMode },
        { header: 'Segments', width: 10, type: 'integer', value: (r) => integer(r.segments) },
        { header: 'Estate', width: 22, value: (r) => exportText(r.estateName) },
        { header: 'Tenant', width: 24, value: (r) => exportText(r.tenantName) },
        { header: 'House', width: 12, value: (r) => exportText(r.houseNumber) },
        { header: 'Failure reason', width: 24, value: (r) => exportText(r.failureReason) },
      ],
      rows: report.records ?? [],
      emptyMessage: 'No SMS message records were returned for this scope and period.',
    },
  ];
}

export function mpesaOperationsSheets(report: MpesaOperationalReport, meta: ExportMeta): XlsxSheet<{ state: string; label: string; count: number; amount_cents: number }>[] {
  const rows = summaryRows(report).map((r) => ({
    state: r.key,
    label: r.label,
    count: r.count,
    amount_cents: r.amountCents,
  }));
  return [
    {
      ...metaTitle('M-PESA operations', meta, '/reports/mpesa', 'Receipt state buckets'),
      columns: [
        { header: 'State', width: 14, value: (r) => r.state },
        { header: 'Label', width: 30, value: (r) => r.label },
        { header: 'Count', width: 10, type: 'integer', value: (r) => integer(r.count) },
        { header: 'Amount (KES)', width: 15, type: 'currency', value: (r) => money(r.amount_cents) },
      ],
      rows,
      emptyMessage: 'No M-PESA receipt states were returned for this scope and period.',
    },
  ];
}

export function bankingOperationsSheets(report: BankingOperationalReport, meta: ExportMeta): XlsxSheet<BankingOperationalReport['byEstate'][number]>[] {
  return [
    {
      ...metaTitle('Banking operations', meta, '/reports/banking (byEstate)', 'Estate banking totals'),
      columns: [
        { header: 'Estate', width: 22, value: (r) => exportText(r.estateName) },
        { header: 'Transactions', width: 13, type: 'integer', value: (r) => integer(r.transactionCount) },
        { header: 'Credits (KES)', width: 15, type: 'currency', value: (r) => money(r.creditsCents) },
        { header: 'Debits (KES)', width: 15, type: 'currency', value: (r) => money(r.debitsCents) },
        { header: 'Unmatched', width: 12, type: 'integer', value: (r) => integer(r.unmatchedCount) },
      ],
      rows: report.byEstate ?? [],
      emptyMessage: 'No estate banking rows were returned for this scope and period.',
    },
  ];
}

type SheetOut = XlsxSheet<never>;

function widen<T>(sheets: XlsxSheet<T>[]): SheetOut[] {
  return sheets as unknown as SheetOut[];
}

export function financialWorkbook(options: {
  management?: ManagementReport;
  payments?: PaymentReportRow[];
  meta: ExportMeta;
}): SheetOut[] {
  const sheets: SheetOut[] = [];
  if (options.management?.arrears) sheets.push(...widen(arrearsSheets(options.management.arrears, options.meta)));
  if (options.management?.recentPayments) {
    sheets.push(...widen(recentPaymentsSheets(options.management.recentPayments, options.meta)));
  }
  if (options.payments) sheets.push(...widen(paymentsSheets(options.payments, options.meta)));
  return sheets;
}

export function utilitiesWorkbook(report?: UtilitiesReport, meta?: ExportMeta): SheetOut[] {
  if (!report || !meta) return [];
  return [
    ...widen(utilitySummarySheets(report, meta)),
    ...widen(utilityChargesSheets(report, meta)),
    ...widen(pendingReadingsSheets(report, meta)),
    ...widen(utilityRatesSheets(report, meta)),
  ];
}

export function completeWorkbook(options: {
  management?: ManagementReport;
  payments?: PaymentReportRow[];
  utilities?: UtilitiesReport;
  sms?: SmsReport;
  mpesa?: MpesaOperationalReport;
  banking?: BankingOperationalReport;
  meta: ExportMeta;
}): SheetOut[] {
  const sheets: SheetOut[] = [];
  if (options.management) {
    if (options.management.arrears) sheets.push(...widen(arrearsSheets(options.management.arrears, options.meta)));
    if (options.management.recentPayments) sheets.push(...widen(recentPaymentsSheets(options.management.recentPayments, options.meta)));
    if (options.management.tenancyMovements) {
      sheets.push(...widen(tenancyMovementsSheets(options.management.tenancyMovements, options.meta)));
    }
  }
  if (options.payments) sheets.push(...widen(paymentsSheets(options.payments, options.meta)));
  if (options.utilities) {
    sheets.push(...widen(utilitySummarySheets(options.utilities, options.meta)));
    sheets.push(...widen(utilityChargesSheets(options.utilities, options.meta)));
    sheets.push(...widen(pendingReadingsSheets(options.utilities, options.meta)));
    sheets.push(...widen(utilityRatesSheets(options.utilities, options.meta)));
  }
  if (options.sms) sheets.push(...widen(smsRecordsSheets(options.sms, options.meta)));
  if (options.mpesa) sheets.push(...widen(mpesaOperationsSheets(options.mpesa, options.meta)));
  if (options.banking) sheets.push(...widen(bankingOperationsSheets(options.banking, options.meta)));
  return sheets;
}

// Sheet row types differ per sheet; the workbook builder only needs the
// common runtime shape.
export function buildExportWorkbook(sheets: readonly unknown[], title: string): Uint8Array {
  return buildXlsxWorkbook(sheets as unknown as XlsxSheet<never>[], { creatorTitle: title });
}

export function exportFileBase(kind: string, meta: ExportMeta): string {
  const scope = meta.scopeLabel && !/^all/i.test(meta.scopeLabel)
    ? `-${meta.scopeLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '').slice(0, 32)}`
    : '';
  return `${kind}-${meta.period}${scope}`;
}
