'use client';

import Link from 'next/link';
import { Alert, Box, Button, Card, Skeleton, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography } from '@mui/material';
import type { SmsReport } from '@/types/api';
import { ApiError } from '@/lib/api/client';
import { dateFormat } from '@/lib/dates/period';
import { formatMaybeNumber, UNAVAILABLE } from '@/lib/formatting/currency';
import { countEntries } from '@/features/reports/reports-v2';
import { ReportBarChart } from '@/features/reports/report-charts';
import { ReportCard, ReportEmpty, ReportStat, ReportStatGrid, ExportAction } from '@/features/reports/report-ui';
import { downloadCsv } from '@/features/reports/export-csv';
import { smsRecordsCsv } from '@/features/reports/exports';
import { buildExportWorkbook, exportFileBase, smsRecordsSheets } from '@/features/reports/xlsx-exports';
import { downloadXlsx } from '@/lib/export/xlsx';

function errText(error: unknown): string {
  return error instanceof ApiError ? error.message : 'The SMS report could not be loaded.';
}

function keyLabel(key: string): string {
  return key ? key.replace(/_/g, ' ') : UNAVAILABLE;
}

export function SmsTab({
  data,
  loading,
  error,
  period,
  scopeLabel = 'Selected estate scope',
}: {
  data?: SmsReport;
  loading: boolean;
  error: unknown;
  period: string;
  scopeLabel?: string;
}) {
  if (loading && !data) {
    return <Card sx={{ p: 2 }} aria-busy="true"><Skeleton height={220} /></Card>;
  }
  if (error && !data) {
    return <Alert severity="error" role="alert">{errText(error)} Figures are hidden rather than guessed.</Alert>;
  }
  if (!data) {
    return <Alert severity="warning" role="alert">SMS reporting data is not available for {period} and the selected estate scope.</Alert>;
  }

  const typeEntries = countEntries(data.byType);
  const versionEntries = countEntries(data.byTemplateVersion);
  const statusData = countEntries(data.byStatus).map(([key, count]) => ({ name: keyLabel(key), Messages: count }));
  const typeData = typeEntries.map(([key, count]) => ({ name: keyLabel(key), Messages: count }));
  const versionData = versionEntries.map(([key, count]) => ({ name: keyLabel(key), Messages: count }));
  const records = Array.isArray(data.records) ? data.records : null;
  const deliveryRate = typeof data.deliveryRatePercent === 'number' ? `${data.deliveryRatePercent}%` : UNAVAILABLE;
  const pendingTotal = data.pending;

  return (
    <Stack spacing={3}>
      <ReportCard
        title="SMS & notifications"
        description="Message delivery and lifecycle status for the selected Nairobi calendar month and estate scope. Delivery rate is sent ÷ attempted (sent + failed + unknown); queued, processing and cancelled messages are not counted as attempted."
        source={`Source: /reports/sms · period ${data.period ?? period}. A missing delivery rate means nothing was attempted in the period, not 0%. Counts come from stored SmsMessage records.`}
        actions={
          <ExportAction
            label="Export SMS records (Excel)"
            disabled={!records}
            onExport={() => {
              const meta = { period: data.period ?? period, scopeLabel };
              downloadXlsx(`${exportFileBase('sms-records', meta)}.xlsx`, buildExportWorkbook(smsRecordsSheets(data, meta), 'SMS message records'));
            }}
            onExportCsv={() => downloadCsv(`sms-records-${data.period ?? period}.csv`, smsRecordsCsv(data))}
          />
        }
      >
        <ReportStatGrid>
          <ReportStat label="Total messages" value={formatMaybeNumber(data.total)} />
          <ReportStat label="Sent" value={formatMaybeNumber(data.sent)} tone="success" />
          <ReportStat label="Failed" value={formatMaybeNumber(data.failed)} tone={(data.failed ?? 0) > 0 ? 'error' : 'default'} />
          <ReportStat label="Pending (queued + processing)" value={formatMaybeNumber(pendingTotal)} tone={(pendingTotal ?? 0) > 0 ? 'warning' : 'default'} />
          <ReportStat label="Unknown" value={formatMaybeNumber(data.unknown)} tone={(data.unknown ?? 0) > 0 ? 'warning' : 'default'} />
          <ReportStat label="Cancelled" value={formatMaybeNumber(data.cancelled)} />
          <ReportStat label="Attempted" value={formatMaybeNumber(data.attempted)} />
          <ReportStat label="Delivery rate" value={deliveryRate} />
          <ReportStat label="Segments billed/queued" value={formatMaybeNumber(data.segments)} />
          <ReportStat label="Statement-linked" value={formatMaybeNumber(data.statementLinked)} />
          <ReportStat label="Protected (G5)" value={formatMaybeNumber(data.protectedCount)} />
          <ReportStat label="Records returned" value={formatMaybeNumber(data.recordCount ?? records?.length)} />
        </ReportStatGrid>
      </ReportCard>

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: 'minmax(0, 1.2fr) minmax(0, 0.8fr)' }, gap: 2 }}>
        <Card sx={{ p: 2, minWidth: 0 }}>
          <ReportBarChart
            title="Messages by status"
            hint="Selected period · lifecycle status counts"
            data={statusData}
            series={[{ key: 'Messages', label: 'Messages', color: '#006494' }]}
            unavailable={!data.byStatus}
            unavailableMessage="Status breakdown is not available in this response."
            emptyMessage="No SMS messages recorded for this period and scope."
            ariaLabel="Bar chart of SMS message counts by delivery status"
          />
        </Card>
        <Card sx={{ p: 2, minWidth: 0 }}>
          <ReportBarChart
            title="Messages by type"
            hint="Selected period · notification categories"
            data={typeData}
            series={[{ key: 'Messages', label: 'Messages', color: '#006494' }]}
            unavailable={!data.byType}
            unavailableMessage="Message type breakdown is not available in this response."
            emptyMessage="No SMS messages recorded for this period and scope."
            ariaLabel="Bar chart of SMS message counts by notification type"
          />
        </Card>
      </Box>

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: 'repeat(2, minmax(0, 1fr))' }, gap: 2 }}>
        <Card sx={{ p: 2, minWidth: 0 }}>
          <Typography variant="subtitle1" component="h3" sx={{ mb: 1 }}>By message type</Typography>
          {!data.byType ? (
            <ReportEmpty title="Message types unavailable" description="The report response did not include a byType breakdown." />
          ) : typeData.length === 0 ? (
            <ReportEmpty title="No messages in period" />
          ) : (
            <TableContainer>
              <Table size="small" aria-label="SMS messages by type">
                <TableHead>
                  <TableRow>
                    <TableCell>Type</TableCell>
                    <TableCell align="right">Messages</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {typeEntries.map(([type, count]) => (
                    <TableRow key={type}>
                      <TableCell>{type}</TableCell>
                      <TableCell align="right">{formatMaybeNumber(count)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </Card>
        <Card sx={{ p: 2, minWidth: 0 }}>
          <Typography variant="subtitle1" component="h3" sx={{ mb: 1 }}>By template version</Typography>
          {!data.byTemplateVersion ? (
            <ReportEmpty title="Template versions unavailable" description="The report response did not include a byTemplateVersion breakdown." />
          ) : versionData.length === 0 ? (
            <ReportEmpty title="No messages in period" />
          ) : (
            <TableContainer>
              <Table size="small" aria-label="SMS messages by template version">
                <TableHead>
                  <TableRow>
                    <TableCell>Template version</TableCell>
                    <TableCell align="right">Messages</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {versionEntries.map(([version, count]) => (
                    <TableRow key={version}>
                      <TableCell>{version}</TableCell>
                      <TableCell align="right">{formatMaybeNumber(count)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </Card>
      </Box>

      <Card sx={{ p: 2, minWidth: 0 }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'flex-start' }} spacing={1} sx={{ mb: 1.5 }}>
          <Box>
            <Typography variant="subtitle1" component="h3">
              Message records ({formatMaybeNumber(data.recordCount ?? records?.length)})
            </Typography>
            <Typography variant="caption" color="text.secondary" component="div">
              Source: /reports/sms records · latest records for the selected period and estate scope.
            </Typography>
          </Box>
          <Button component={Link} href="/sms" size="small" variant="outlined">Open SMS workspace</Button>
        </Stack>
        {records === null ? (
          <ReportEmpty title="Message records unavailable" description="The report response did not include message records. This is not confirmation that no messages were sent." />
        ) : records.length === 0 ? (
          <ReportEmpty title="No SMS messages in this period" description="No SmsMessage records were created in the selected month and estate scope." />
        ) : (
          <>
            <TableContainer>
              <Table size="small" aria-label="SMS message records">
                <TableHead>
                  <TableRow>
                    <TableCell>Created</TableCell>
                    <TableCell>Status</TableCell>
                    <TableCell>Type</TableCell>
                    <TableCell>Tenant / house</TableCell>
                    <TableCell>Template</TableCell>
                    <TableCell align="right">Segments</TableCell>
                    <TableCell>Delivery mode</TableCell>
                    <TableCell>Failure reason</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {records.slice(0, 100).map((record) => (
                    <TableRow key={record.id}>
                      <TableCell sx={{ whiteSpace: 'nowrap' }}>
                        {record.createdAt ? dateFormat(record.createdAt, 'DD MMM YYYY HH:mm') : '—'}
                      </TableCell>
                      <TableCell>{record.status || '—'}</TableCell>
                      <TableCell>{record.type || '—'}</TableCell>
                      <TableCell>
                        <Typography variant="body2">{record.tenantName || record.tenantId || '—'}</Typography>
                        <Typography variant="caption" color="text.secondary">
                          {[record.houseNumber ? `House ${record.houseNumber}` : null, record.estateName].filter(Boolean).join(' · ') || '—'}
                        </Typography>
                      </TableCell>
                      <TableCell>{record.templateVersion || record.notificationVersion || '—'}</TableCell>
                      <TableCell align="right">{formatMaybeNumber(record.segments)}</TableCell>
                      <TableCell>{record.deliveryMode || '—'}</TableCell>
                      <TableCell>
                        <Typography variant="caption" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>
                          {record.failureReason || '—'}
                        </Typography>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
            {records.length > 100 ? (
              <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 1 }}>
                Showing the latest 100 of {records.length} records returned. Export the CSV for all returned rows.
              </Typography>
            ) : null}
          </>
        )}
      </Card>
    </Stack>
  );
}
