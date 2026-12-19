// Consistent CSV builders for Reports V2. Values are exported exactly as
// returned by the backend; missing values remain empty and are never coerced to
// zero. Financial amounts stay in integer cents. Internal MongoDB ObjectIds are
// not exported; human-readable labels (estate/house/tenant names) are used.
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
import { toCsv } from './export-csv';
import { exportText } from './export-text';
import { utilitySliceFor } from './reports-v2';

export function arrearsCsv(rows: ArrearsRow[]): string {
  return toCsv(
    [
      { header: 'estate_name', value: (r) => exportText(r.estateName) },
      { header: 'tenant', value: (r) => exportText(r.tenant) },
      { header: 'house', value: (r) => exportText(r.house) },
      { header: 'period', value: (r) => r.period },
      { header: 'charge_type', value: (r) => r.chargeType },
      { header: 'due_cents', value: (r) => r.dueCents },
      { header: 'paid_cents', value: (r) => r.paidCents },
      { header: 'balance_cents', value: (r) => r.balanceCents },
      { header: 'status', value: (r) => r.status },
    ],
    rows
  );
}

export function recentPaymentsCsv(rows: NonNullable<ManagementReport['recentPayments']>): string {
  return toCsv(
    [
      { header: 'payment_date', value: (p) => p.paymentDate },
      { header: 'amount_cents', value: (p) => p.amountCents },
      { header: 'period', value: (p) => p.period },
      { header: 'reference', value: (p) => exportText(p.paymentReference) },
      { header: 'origin', value: (p) => p.origin },
      { header: 'tender_method', value: (p) => p.tenderMethod },
      { header: 'estate_name', value: (p) => exportText(p.estateName) },
      { header: 'house_number', value: (p) => exportText(p.houseNumber) },
      { header: 'tenant_name', value: (p) => exportText(p.tenantName) },
    ],
    rows
  );
}

export function paymentsCsv(rows: PaymentReportRow[]): string {
  return toCsv(
    [
      { header: 'payment_date', value: (p) => p.paymentDate },
      { header: 'amount_cents', value: (p) => p.amountCents },
      { header: 'period', value: (p) => p.period },
      { header: 'origin', value: (p) => p.origin },
      { header: 'tender_method', value: (p) => p.tenderMethod },
      { header: 'status', value: (p) => p.status },
      { header: 'reference', value: (p) => exportText(p.paymentReference) },
      { header: 'evidence_reference', value: (p) => exportText(p.evidenceReference) },
      { header: 'estate_name', value: (p) => exportText(p.estateName) },
      { header: 'house_number', value: (p) => exportText(p.houseNumber) },
      { header: 'tenant_name', value: (p) => exportText(p.tenantName) },
    ],
    rows
  );
}

export function utilityChargesCsv(report: UtilitiesReport): string {
  return toCsv(
    [
      { header: 'estate_name', value: (r) => exportText(r.estateName) },
      { header: 'house_number', value: (r) => exportText(r.houseNumber) },
      { header: 'utility_type', value: (r) => r.utilityType },
      { header: 'period', value: (r) => r.period },
      { header: 'billing_method', value: (r) => r.billingMethod },
      { header: 'consumption_milli', value: (r) => r.consumptionMilli },
      { header: 'billed_cents', value: (r) => r.billedCents },
      { header: 'adjustments_cents', value: (r) => r.adjustmentsCents },
      { header: 'paid_cents', value: (r) => r.paidCents },
      { header: 'balance_cents', value: (r) => r.balanceCents },
    ],
    report.houses
  );
}

export function pendingReadingsCsv(report: UtilitiesReport): string {
  return toCsv(
    [
      { header: 'estate_name', value: (r) => exportText(r.estateName) },
      { header: 'house_number', value: (r) => exportText(r.houseNumber) },
      { header: 'utility_type', value: (r) => r.utilityType },
      { header: 'period', value: (r) => r.period },
      { header: 'kind', value: (r) => r.kind },
      { header: 'reading_milli', value: (r) => r.readingMilli },
      { header: 'reading_at', value: (r) => r.readingAt },
      { header: 'created_at', value: (r) => r.createdAt },
    ],
    report.pendingReadings
  );
}

export function utilityRatesCsv(report: UtilitiesReport): string {
  return toCsv(
    [
      { header: 'estate_name', value: (r) => exportText(r.estateName) },
      { header: 'utility_type', value: (r) => r.utilityType },
      { header: 'rate_currency_per_unit', value: (r) => r.rateCurrencyPerUnit },
      { header: 'rate_milli_cents_per_unit', value: (r) => r.rateMilliCentsPerUnit },
      { header: 'effective_from_period', value: (r) => r.effectiveFromPeriod },
      { header: 'version', value: (r) => r.version },
    ],
    report.rates
  );
}

export function utilitySummaryCsv(report: UtilitiesReport): string {
  const types: UtilityType[] = ['WATER', 'ELECTRICITY'];
  const rows = types.flatMap((type) => {
    const slice = utilitySliceFor(report, type);
    return slice ? [{ type, slice }] : [];
  });
  return toCsv(
    [
      { header: 'utility_type', value: (r) => r.type },
      { header: 'consumption_milli', value: (r) => r.slice.consumptionMilli },
      { header: 'consumption_units', value: (r) => r.slice.consumptionUnits },
      { header: 'billed_cents', value: (r) => r.slice.billedCents },
      { header: 'metered_billed_cents', value: (r) => r.slice.meteredBilledCents },
      { header: 'manual_billed_cents', value: (r) => r.slice.manualBilledCents },
      { header: 'adjustments_cents', value: (r) => r.slice.adjustmentsCents },
      { header: 'paid_cents', value: (r) => r.slice.paidCents },
      { header: 'balance_cents', value: (r) => r.slice.balanceCents },
      { header: 'charge_count', value: (r) => r.slice.chargeCount },
      { header: 'reading_count', value: (r) => r.slice.readingCount },
    ],
    rows
  );
}

export function tenancyMovementsCsv(movements: TenancyMovements): string {
  return toCsv(
    [
      { header: 'movement_type', value: (r) => r.type },
      { header: 'occurred_at', value: (r) => r.occurredAt },
      { header: 'status', value: (r) => r.status },
      { header: 'estate_name', value: (r) => exportText(r.estateName) },
      { header: 'house_number', value: (r) => exportText(r.houseNumber) },
      { header: 'tenant_name', value: (r) => exportText(r.tenantName) },
      { header: 'close_reason', value: (r) => exportText(r.closeReason) },
    ],
    movements.rows
  );
}

export function smsRecordsCsv(report: SmsReport): string {
  return toCsv(
    [
      { header: 'created_at', value: (r) => r.createdAt },
      { header: 'sent_at', value: (r) => r.sentAt },
      { header: 'status', value: (r) => r.status },
      { header: 'type', value: (r) => r.type },
      { header: 'template_version', value: (r) => r.templateVersion },
      { header: 'period', value: (r) => r.period },
      { header: 'delivery_mode', value: (r) => r.deliveryMode },
      { header: 'segments', value: (r) => r.segments },
      { header: 'estate_name', value: (r) => exportText(r.estateName) },
      { header: 'tenant_name', value: (r) => exportText(r.tenantName) },
      { header: 'house_number', value: (r) => exportText(r.houseNumber) },
      { header: 'failure_reason', value: (r) => exportText(r.failureReason) },
    ],
    report.records ?? []
  );
}

export function mpesaOperationsCsv(report: MpesaOperationalReport): string {
  const rows = summaryRows(report).map((r) => ({
    state: r.key,
    label: r.label,
    count: r.count,
    amount_cents: r.amountCents,
  }));
  return toCsv(
    [
      { header: 'state', value: (r) => r.state },
      { header: 'label', value: (r) => exportText(r.label) },
      { header: 'count', value: (r) => r.count },
      { header: 'amount_cents', value: (r) => r.amount_cents },
    ],
    rows
  );
}

export function bankingOperationsCsv(report: BankingOperationalReport): string {
  return toCsv(
    [
      { header: 'estate_name', value: (r) => exportText(r.estateName) },
      { header: 'transaction_count', value: (r) => r.transactionCount },
      { header: 'credits_cents', value: (r) => r.creditsCents },
      { header: 'debits_cents', value: (r) => r.debitsCents },
      { header: 'unmatched_count', value: (r) => r.unmatchedCount },
    ],
    report.byEstate
  );
}
