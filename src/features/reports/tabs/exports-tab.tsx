'use client';

import { Alert, Box, Stack, Typography } from '@mui/material';
import type { ManagementReport, BankingOperationalReport, MpesaOperationalReport, PaymentReportRow, UtilitiesReport } from '@/lib/api/reports';
import type { SmsReport } from '@/types/api';
import { ReportCard, ExportCard, ExportAction, MetricDefinitions, ReportEmpty } from '@/features/reports/report-ui';
import { downloadCsv } from '@/features/reports/export-csv';
import {
  arrearsCsv,
  bankingOperationsCsv,
  mpesaOperationsCsv,
  paymentsCsv,
  pendingReadingsCsv,
  recentPaymentsCsv,
  smsRecordsCsv,
  tenancyMovementsCsv,
  utilityChargesCsv,
  utilityRatesCsv,
  utilitySummaryCsv,
} from '@/features/reports/exports';
import {
  arrearsSheets,
  bankingOperationsSheets,
  buildExportWorkbook,
  completeWorkbook,
  exportFileBase,
  financialWorkbook,
  mpesaOperationsSheets,
  paymentsSheets,
  pendingReadingsSheets,
  recentPaymentsSheets,
  smsRecordsSheets,
  tenancyMovementsSheets,
  utilitiesWorkbook,
  utilityChargesSheets,
  utilityRatesSheets,
  utilitySummarySheets,
  type ExportMeta,
} from '@/features/reports/xlsx-exports';
import { downloadXlsx } from '@/lib/export/xlsx';

const EXPORT_GRID_SX = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))',
  gap: 2,
} as const;

function ExportSection({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <Box component="section">
      <Typography variant="subtitle1" component="h2" sx={{ mb: 0.25 }}>{title}</Typography>
      <Typography variant="caption" color="text.secondary" component="p" sx={{ mb: 1.5, lineHeight: 1.45 }}>
        {description}
      </Typography>
      <Box sx={EXPORT_GRID_SX}>{children}</Box>
    </Box>
  );
}

export function ExportsTab({
  period,
  scopeLabel,
  management,
  managementLoading,
  utilities,
  utilitiesLoading,
  sms,
  smsLoading,
  payments,
  paymentsLoading,
  paymentsError,
  mpesa,
  mpesaLoading,
  mpesaEnabled,
  banking,
  bankingLoading,
  bankingEnabled,
  capabilitiesReady,
}: {
  period: string;
  scopeLabel: string;
  management?: ManagementReport;
  managementLoading: boolean;
  utilities?: UtilitiesReport;
  utilitiesLoading: boolean;
  sms?: SmsReport;
  smsLoading: boolean;
  payments?: PaymentReportRow[];
  paymentsLoading: boolean;
  paymentsError: unknown;
  mpesa?: MpesaOperationalReport;
  mpesaLoading: boolean;
  mpesaEnabled: boolean;
  banking?: BankingOperationalReport;
  bankingLoading: boolean;
  bankingEnabled: boolean;
  capabilitiesReady: boolean;
}) {
  const meta: ExportMeta = { period, scopeLabel };
  const managementReady = Boolean(management) && !managementLoading;
  const utilitiesReady = Boolean(utilities) && !utilitiesLoading;
  const smsReady = Boolean(sms) && !smsLoading;
  const paymentsReady = Boolean(payments) && !paymentsLoading;
  const mpesaReady = capabilitiesReady && mpesaEnabled && Boolean(mpesa) && !mpesaLoading;
  const bankingReady = capabilitiesReady && bankingEnabled && Boolean(banking) && !bankingLoading;

  const download = (kind: string, sheets: Parameters<typeof buildExportWorkbook>[0], title: string) => {
    if (sheets.length === 0) return;
    downloadXlsx(`${exportFileBase(kind, meta)}.xlsx`, buildExportWorkbook(sheets, title));
  };

  const combinedSheets = completeWorkbook({
    management: managementReady ? management : undefined,
    payments: paymentsReady ? payments : undefined,
    utilities: utilitiesReady ? utilities : undefined,
    sms: smsReady ? sms : undefined,
    mpesa: mpesaReady ? mpesa : undefined,
    banking: bankingReady ? banking : undefined,
    meta,
  });

  return (
    <Stack spacing={3}>
      <ReportCard
        title="Excel workbooks"
        description={`Styled .xlsx workbooks for period ${period} and the selected estate scope (${scopeLabel}). Each workbook has named sheets, a title/period/scope header, frozen column headers, filters, formatted numeric/currency/date/percentage cells, and honest empty-sheet messages. CSV remains available as a secondary download.`}
        source="Every export is generated from the same reporting endpoints that feed the tabs. The frontend only serialises returned rows; it does not recalculate or aggregate them. Text cells that begin with a formula trigger are neutralised."
        actions={
          <ExportAction
            label="Complete workbook"
            disabled={combinedSheets.length === 0}
            onExport={() => download('complete-report', combinedSheets, 'Complete reporting workbook')}
          />
        }
      >
        <Alert severity="info" sx={{ mb: 1 }}>
          Exports cover only data already loaded for the selected period and estate scope. Unavailable or unentitled sources keep their download disabled rather than exporting an empty substitute. Amounts are written as numeric currency cells in KES; date and percentage cells use Excel formats.
        </Alert>
        <ExportSection
          title="Financial"
          description="Workbooks for charge-level arrears and confirmed payment rows from /reports/management and /reports/payments."
        >
          <ExportCard
            title="Open charge balances"
            description={`Charge-level open RentCharge rows from /reports/management arrears for ${management?.period ?? period}. Sheets: Open charge balances.`}
            disabled={!managementReady || !Array.isArray(management?.arrears)}
            onExport={() => download('arrears', arrearsSheets(management?.arrears ?? [], meta), 'Open charge balances')}
            onExportCsv={() => downloadCsv(`arrears-${management?.period ?? period}.csv`, arrearsCsv(management?.arrears ?? []))}
          />
          <ExportCard
            title="Recent payments"
            description={`Recent Payment rows from /reports/management recentPayments for ${management?.period ?? period}. Sheets: Recent payments.`}
            disabled={!managementReady || !Array.isArray(management?.recentPayments)}
            onExport={() => download('recent-payments', recentPaymentsSheets(management?.recentPayments ?? [], meta), 'Recent payments')}
            onExportCsv={() => downloadCsv(`recent-payments-${management?.period ?? period}.csv`, recentPaymentsCsv(management?.recentPayments ?? []))}
          />
          <ExportCard
            title="Confirmed payments in period"
            description={`Confirmed payments dated in ${period} from /reports/payments (latest 100 rows). Sheets: Confirmed payments.`}
            disabled={!paymentsReady}
            onExport={() => download('payments', paymentsSheets(payments ?? [], meta), 'Confirmed payments')}
            onExportCsv={() => downloadCsv(`payments-${period}.csv`, paymentsCsv(payments ?? []))}
          />
          <ExportCard
            title="Combined financial workbook"
            description="One workbook combining every loaded financial source: open balances, recent payments and confirmed payments."
            disabled={financialWorkbook({ management: managementReady ? management : undefined, payments: paymentsReady ? payments : undefined, meta }).length === 0}
            onExport={() =>
              download(
                'financial-report',
                financialWorkbook({ management: managementReady ? management : undefined, payments: paymentsReady ? payments : undefined, meta }),
                'Financial reporting workbook'
              )
            }
          />
        </ExportSection>
      </ReportCard>

      <ReportCard title="Operational exports" description="Utilities, occupancy and SMS records returned for the selected scope.">
        <Alert severity="info" sx={{ mb: 2 }}>
          Utility consumption is stored in milli-units and exported as integer milli-value columns alongside units. Water (m³) and electricity (kWh) are separate sheets/columns and are never summed across units.
        </Alert>
        <Stack spacing={2.5}>
          <ExportSection
            title="Utilities"
            description="Consumption and billing rows from /reports/utilities. Water and electricity remain separate."
          >
            <ExportCard
              title="Utility summary by type"
              description={`Water and electricity consumption, billed, paid and balance totals for ${utilities?.period ?? period}. Sheets: Utility summary.`}
              disabled={!utilitiesReady || !utilities?.byUtilityType}
              onExport={() => download('utility-summary', utilitySummarySheets(utilities!, meta), 'Utility summary')}
              onExportCsv={() => downloadCsv(`utility-summary-${utilities?.period ?? period}.csv`, utilitySummaryCsv(utilities!))}
            />
            <ExportCard
              title="Utility charge rows"
              description="Charge-level utility rows with consumption, adjustments and balances from /reports/utilities houses. Sheets: Utility charge rows."
              disabled={!utilitiesReady || !Array.isArray(utilities?.houses)}
              onExport={() => download('utility-charges', utilityChargesSheets(utilities!, meta), 'Utility charge rows')}
              onExportCsv={() => downloadCsv(`utility-charges-${utilities?.period ?? period}.csv`, utilityChargesCsv(utilities!))}
            />
            <ExportCard
              title="Pending readings"
              description="RECORDED readings awaiting approval from /reports/utilities pendingReadings. Sheets: Pending readings."
              disabled={!utilitiesReady || !Array.isArray(utilities?.pendingReadings)}
              onExport={() => download('pending-readings', pendingReadingsSheets(utilities!, meta), 'Pending readings')}
              onExportCsv={() => downloadCsv(`pending-readings-${utilities?.period ?? period}.csv`, pendingReadingsCsv(utilities!))}
            />
            <ExportCard
              title="Utility rates"
              description="Effective-dated rate versions with raw rate values from /reports/utilities rates. Sheets: Utility rates."
              disabled={!utilitiesReady || !Array.isArray(utilities?.rates)}
              onExport={() => download('utility-rates', utilityRatesSheets(utilities!, meta), 'Utility rates')}
              onExportCsv={() => downloadCsv(`utility-rates-${utilities?.period ?? period}.csv`, utilityRatesCsv(utilities!))}
            />
            <ExportCard
              title="Combined utilities workbook"
              description="One multi-sheet workbook: Utility summary, Utility charge rows, Pending readings and Utility rates."
              disabled={utilitiesWorkbook(utilitiesReady ? utilities : undefined, meta).length === 0}
              onExport={() => download('utilities-report', utilitiesWorkbook(utilitiesReady ? utilities : undefined, meta), 'Utilities workbook')}
            />
          </ExportSection>

          <ExportSection
            title="Occupancy"
            description="Tenancy movements within the selected month from /reports/management tenancyMovements."
          >
            <ExportCard
              title="Tenancy movements"
              description={`Move-ins and move-outs for ${management?.tenancyMovements?.period ?? management?.period ?? period}. Sheets: Tenancy movements.`}
              disabled={!managementReady || !management?.tenancyMovements}
              onExport={() =>
                download(
                  'tenancy-movements',
                  tenancyMovementsSheets(management!.tenancyMovements!, { ...meta, period: management!.tenancyMovements!.period ?? period }),
                  'Tenancy movements'
                )
              }
              onExportCsv={() =>
                downloadCsv(
                  `tenancy-movements-${management?.tenancyMovements?.period ?? management?.period ?? period}.csv`,
                  tenancyMovementsCsv(management!.tenancyMovements!)
                )
              }
            />
          </ExportSection>

          <ExportSection
            title="SMS & notifications"
            description="Message records for the selected month from /reports/sms."
          >
            <ExportCard
              title="SMS message records"
              description={`Latest message records with status, type, template version and failure reason for ${sms?.period ?? period}. Sheets: SMS message records.`}
              disabled={!smsReady || !Array.isArray(sms?.records)}
              onExport={() => download('sms-records', smsRecordsSheets(sms!, meta), 'SMS message records')}
              onExportCsv={() => downloadCsv(`sms-records-${sms?.period ?? period}.csv`, smsRecordsCsv(sms!))}
            />
          </ExportSection>
        </Stack>
      </ReportCard>

      <ReportCard
        title="Product-gated exports"
        description="Available only when the client subscription includes the product and the backend report loaded successfully."
      >
        {!capabilitiesReady ? (
          <ReportEmpty
            title="Product access could not be confirmed"
            description="Banking and M-PESA exports stay disabled until entitlement is resolved. Unknown access is never treated as enabled."
          />
        ) : (
          <ExportSection
            title="Banking & M-PESA"
            description="Read-only operational reports. Disabled products never issue requests and never export placeholder rows."
          >
            <ExportCard
              title="M-PESA operations"
              description={
                mpesaEnabled
                  ? 'Receipt state buckets from /reports/mpesa. The export is disabled if figures do not reconcile. Sheets: M-PESA operations.'
                  : 'Requires M-PESA product entitlement. Not included in this account subscription.'
              }
              disabled={!mpesaReady}
              onExport={() => download('mpesa-operations', mpesaOperationsSheets(mpesa!, meta), 'M-PESA operations')}
              onExportCsv={() => downloadCsv(`mpesa-operations-${mpesa?.period ?? period}.csv`, mpesaOperationsCsv(mpesa!))}
            />
            <ExportCard
              title="Banking operations"
              description={
                bankingEnabled
                  ? 'Estate banking totals from /reports/banking byEstate. Sheets: Banking operations.'
                  : 'Requires Banking product entitlement. Not included in this account subscription.'
              }
              disabled={!bankingReady}
              onExport={() => download('banking-operations', bankingOperationsSheets(banking!, meta), 'Banking operations')}
              onExportCsv={() => downloadCsv(`banking-operations-${banking?.period ?? period}.csv`, bankingOperationsCsv(banking!))}
            />
          </ExportSection>
        )}
        {paymentsError && !payments ? (
          <Alert severity="warning" role="alert" sx={{ mt: 1.5 }}>
            Payment rows could not be loaded, so the confirmed payments export is disabled. Figures are not substituted.
          </Alert>
        ) : null}
      </ReportCard>

      <MetricDefinitions />
    </Stack>
  );
}
