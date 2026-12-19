'use client';

// Meter reading capture, approval, rejection and correction for a house.
// All consumption and billing arithmetic is authoritative on the backend:
// the dialog sends exact decimal strings, and readings are displayed from
// stored milli-unit values without client-side recomputation.

import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  Box,
  Button,
  Card,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Select,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { Gauge } from 'lucide-react';
import {
  utilitiesApi,
  type BaselineReason,
  type UtilityRate,
  type UtilityReading,
  type UtilityType,
} from '@/lib/api/utilities';
import { ApiError, apiErrorMessage, newIdempotencyKey } from '@/lib/api/client';
import { dateFormat } from '@/lib/dates/period';
import { useCachedQuery } from '@/hooks/use-cached-query';
import { FreshnessBadge } from '@/components/data-display/freshness-badge';
import { useSession } from '@/features/auth/session-context';
import { identityKeyFromUser, readLocalSessionMarker } from '@/lib/session/local-session-marker';
import { useSyncQueue } from '@/lib/sync/use-sync-queue';
import { useConnectivity } from '@/lib/sync/connectivity';
import { enqueue, discardItem, retryItem } from '@/lib/sync/sync-queue';
import type { SyncQueueItem } from '@/lib/storage/db';
import type { CaptureReadingInput } from '@/lib/api/utilities';
import { DataTable, type DataTableColumn } from '@/components/data-display/data-table';
import {
  formatMilliFixed,
  formatRatePerUnit,
  utilityUnit,
  validateBaselineForFirstReading,
  validateReadingInput,
} from './utility-format';

const STATUS_COLOR: Record<string, 'success' | 'warning' | 'error' | 'default'> = {
  APPROVED: 'success',
  RECORDED: 'warning',
  REJECTED: 'error',
  SUPERSEDED: 'default',
};

const KINDS = ['REGULAR', 'CLOSING', 'OPENING', 'RESET'] as const;
const BASELINE_REASONS: BaselineReason[] = ['INITIAL', 'METER_REPLACED', 'MOVE_IN', 'CORRECTION'];

function currentPeriod(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function latestRateFor(rates: UtilityRate[] | undefined, utilityType: UtilityType): UtilityRate | null {
  const matching = (rates ?? [])
    .filter((r) => r.utilityType === utilityType)
    .sort((a, b) => {
      if (a.effectiveFromPeriod !== b.effectiveFromPeriod) {
        return a.effectiveFromPeriod < b.effectiveFromPeriod ? 1 : -1;
      }
      return (b.version ?? 0) - (a.version ?? 0);
    });
  return matching[0] ?? null;
}

export function UtilitiesReadingsCard({
  houseId,
  estateId,
  canManage = false,
}: {
  houseId: string;
  estateId?: string | null;
  canManage?: boolean;
}) {
  const qc = useQueryClient();
  const { user } = useSession();
  const identity = user ? identityKeyFromUser(user) : 'anon';
  const queue = useSyncQueue();
  const [captureOpen, setCaptureOpen] = useState(false);
  const [rejectTarget, setRejectTarget] = useState<UtilityReading | null>(null);
  const [correctTarget, setCorrectTarget] = useState<UtilityReading | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const readingsQuery = useCachedQuery(
    `${identity}:utilities:readings:house:${houseId}`,
    ['utilities', 'readings', 'house', houseId],
    () => utilitiesApi.listHouseReadings(houseId),
    { enabled: Boolean(houseId) }
  );
  const ratesQuery = useQuery({
    queryKey: ['utilities', 'rates', estateId ?? 'all'],
    queryFn: () => utilitiesApi.listRates({ estateId: estateId || undefined }),
    enabled: Boolean(estateId),
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['utilities', 'readings'] });
    qc.invalidateQueries({ queryKey: ['house-billing-account', houseId] });
    qc.invalidateQueries({ queryKey: ['reports'] });
  };

  const approve = useMutation({
    mutationFn: (id: string) => utilitiesApi.approveReading(id),
    onSuccess: () => {
      setNotice('Reading approved.');
      setActionError(null);
      invalidate();
    },
    onError: (err) =>
      setActionError(apiErrorMessage(err, 'Unable to approve reading.')),
  });

  const readings = readingsQuery.data ?? [];
  const houseQueue = queue.filter((item) => {
    if (item.operation !== 'capture-utility-reading') return false;
    const payload = item.payload as { houseId?: string } | null;
    return payload?.houseId === houseId;
  });
  const rates = ratesQuery.data ?? [];

  const columns = useMemo<DataTableColumn<UtilityReading>[]>(() => [
    { key: 'period', header: 'Period', render: (r) => r.period },
    {
      key: 'utility',
      header: 'Utility',
      render: (r) => (
        <Stack direction="row" spacing={0.5} alignItems="center">
          <Typography variant="body2" fontWeight={600}>{r.utilityType}</Typography>
          <Typography variant="caption" color="text.secondary">({utilityUnit(r.utilityType)})</Typography>
        </Stack>
      ),
    },
    { key: 'kind', header: 'Kind', render: (r) => r.kind },
    {
      key: 'reading',
      header: 'Reading',
      align: 'right',
      render: (r) => `${formatMilliFixed(r.readingMilli)} ${utilityUnit(r.utilityType)}`,
    },
    {
      key: 'previous',
      header: 'Previous',
      align: 'right',
      render: (r) => (r.previousReadingMilli == null ? '—' : formatMilliFixed(r.previousReadingMilli)),
    },
    {
      key: 'consumption',
      header: 'Consumption',
      align: 'right',
      render: (r) => (r.consumptionMilli == null ? '—' : `${formatMilliFixed(r.consumptionMilli)} ${utilityUnit(r.utilityType)}`),
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => (
        <Stack spacing={0.5}>
          <Chip size="small" label={r.status} color={STATUS_COLOR[r.status] ?? 'default'} variant="outlined" />
          {r.baselineReason ? (
            <Typography variant="caption" color="text.secondary">Baseline: {r.baselineReason}</Typography>
          ) : null}
          {r.reason ? <Typography variant="caption" color="text.secondary">{r.reason}</Typography> : null}
        </Stack>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (r) => {
        if (!canManage) return <Typography variant="caption" color="text.secondary">Read-only</Typography>;
        return (
          <Stack direction="row" spacing={0.5} justifyContent="flex-end" flexWrap="wrap" useFlexGap>
            {r.status === 'RECORDED' ? (
              <>
                <Button
                  size="small"
                  variant="outlined"
                  disabled={approve.isPending}
                  onClick={() => {
                    setActionError(null);
                    setNotice(null);
                    approve.mutate(r._id);
                  }}
                >
                  Approve
                </Button>
                <Button size="small" color="warning" onClick={() => setRejectTarget(r)}>
                  Reject
                </Button>
              </>
            ) : null}
            {(r.status === 'RECORDED' || r.status === 'APPROVED') && r.kind !== 'CORRECTION' ? (
              <Button size="small" onClick={() => setCorrectTarget(r)}>
                Correct
              </Button>
            ) : null}
          </Stack>
        );
      },
    },
  ], [approve, canManage]);

  return (
    <Stack spacing={2}>
      <Card sx={{ p: 2 }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} spacing={1}>
          <Box>
            <Typography variant="subtitle2">Effective utility rates</Typography>
            <Typography variant="caption" color="text.secondary">
              Rates are effective-dated per estate. Billing uses the latest version starting on or before the billing period.
            </Typography>
          </Box>
          {canManage ? (
            <Button variant="contained" size="small" onClick={() => setCaptureOpen(true)} disabled={!houseId}>
              Capture reading
            </Button>
          ) : null}
        </Stack>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ mt: 1.5 }} flexWrap="wrap" useFlexGap>
          {(['WATER', 'ELECTRICITY'] as const).map((type) => {
            const rate = latestRateFor(rates, type);
            return (
              <Box key={type} sx={{ minWidth: 180 }}>
                <Typography variant="caption" color="text.secondary">
                  {type === 'WATER' ? 'Water' : 'Electricity'} rate
                </Typography>
                <Typography fontWeight={600}>
                  {rate ? `${formatRatePerUnit(rate.rateMilliCentsPerUnit)} per ${utilityUnit(type)}` : 'Not available'}
                </Typography>
                {rate ? (
                  <Typography variant="caption" color="text.secondary">
                    From {rate.effectiveFromPeriod} · version {rate.version}
                  </Typography>
                ) : null}
              </Box>
            );
          })}
        </Stack>
      </Card>

      {readingsQuery.freshness !== 'live' ? (
        <Box>
          <FreshnessBadge freshness={readingsQuery.freshness} cachedAt={readingsQuery.cachedAt} />
        </Box>
      ) : null}

      {actionError ? <Alert severity="error" onClose={() => setActionError(null)}>{actionError}</Alert> : null}
      {notice ? <Alert severity="success" onClose={() => setNotice(null)}>{notice}</Alert> : null}

      {houseQueue.length > 0 ? (
        <OfflineSubmissionCard
          items={houseQueue}
          onRetry={(id) => {
            setActionError(null);
            void retryItem(id).catch(() => setActionError('Unable to retry queued reading.'));
          }}
          onDiscard={(id) => {
            setActionError(null);
            void discardItem(id).catch(() => setActionError('Unable to discard queued reading.'));
          }}
        />
      ) : null}

      <Card>
        <Box sx={{ px: 2, pt: 2 }}>
          <Typography variant="subtitle2">Meter readings</Typography>
          <Typography variant="caption" color="text.secondary">
            Only APPROVED readings are used by metered billing. Corrections are recorded as new readings requiring approval.
          </Typography>
        </Box>
        <DataTable
          columns={columns}
          rows={readingsQuery.data}
          rowKey={(r) => r._id}
          isLoading={readingsQuery.isLoading}
          error={readingsQuery.error}
          emptyIcon={Gauge}
          emptyTitle="No utility readings yet"
          emptyDescription="Capture a reading to start metered billing for this house."
          renderMobileCard={(r) => (
            <Card variant="outlined" sx={{ p: 2 }}>
              <Stack direction="row" justifyContent="space-between" alignItems="center">
                <Typography fontWeight={600}>{r.period} · {r.utilityType}</Typography>
                <Chip size="small" label={r.status} color={STATUS_COLOR[r.status] ?? 'default'} variant="outlined" />
              </Stack>
              <Typography variant="body2" color="text.secondary">
                {r.kind} · Reading {formatMilliFixed(r.readingMilli)} {utilityUnit(r.utilityType)} · Consumption {r.consumptionMilli == null ? '—' : formatMilliFixed(r.consumptionMilli)}
              </Typography>
              {r.reason ? <Typography variant="caption" color="text.secondary">{r.reason}</Typography> : null}
              {canManage && r.status === 'RECORDED' ? (
                <Stack direction="row" spacing={1} sx={{ mt: 1 }}>
                  <Button size="small" variant="outlined" onClick={() => approve.mutate(r._id)} disabled={approve.isPending}>Approve</Button>
                  <Button size="small" color="warning" onClick={() => setRejectTarget(r)}>Reject</Button>
                  <Button size="small" onClick={() => setCorrectTarget(r)}>Correct</Button>
                </Stack>
              ) : canManage && r.status === 'APPROVED' && r.kind !== 'CORRECTION' ? (
                <Button size="small" sx={{ mt: 1 }} onClick={() => setCorrectTarget(r)}>Correct</Button>
              ) : null}
            </Card>
          )}
        />
      </Card>

      {captureOpen ? (
        <CaptureReadingDialog
          houseId={houseId}
          estateId={estateId ?? null}
          readings={readings}
          onClose={() => setCaptureOpen(false)}
          onCaptured={(reused) => {
            setCaptureOpen(false);
            setNotice(reused ? 'Reading already recorded (idempotent).' : 'Reading recorded and awaiting approval.');
            invalidate();
          }}
          onQueued={() => {
            setCaptureOpen(false);
            setNotice('Saved locally on this device — waiting for connectivity. It is an unapproved submission and is not billed until the server validates it.');
          }}
        />
      ) : null}
      {rejectTarget ? (
        <RejectReadingDialog
          reading={rejectTarget}
          onClose={() => setRejectTarget(null)}
          onRejected={() => {
            setRejectTarget(null);
            setNotice('Reading rejected.');
            invalidate();
          }}
        />
      ) : null}
      {correctTarget ? (
        <CorrectReadingDialog
          reading={correctTarget}
          onClose={() => setCorrectTarget(null)}
          onCorrected={() => {
            setCorrectTarget(null);
            setNotice('Correction recorded as a new reading and requires approval.');
            invalidate();
          }}
        />
      ) : null}
    </Stack>
  );
}

function OfflineSubmissionCard({
  items,
  onRetry,
  onDiscard,
}: {
  items: SyncQueueItem[];
  onRetry: (id: string) => void;
  onDiscard: (id: string) => void;
}) {
  return (
    <Card sx={{ p: 2 }}>
      <Typography variant="subtitle2">Queued reading submissions ({items.length})</Typography>
      <Typography variant="caption" color="text.secondary" component="div" sx={{ mb: 1.5 }}>
        These are unapproved local submissions saved on this device. The backend validates them when connectivity returns; they are never approved, billed or posted locally.
      </Typography>
      <Stack spacing={1.5} divider={<Box sx={{ borderTop: '1px solid', borderColor: 'divider' }} />}>
        {items.map((item) => {
          const payload = item.payload as { input?: CaptureReadingInput } | null;
          const input = payload?.input;
          const statusLabel: Record<SyncQueueItem['status'], string> = {
            pending: 'Pending — unapproved local submission',
            syncing: 'Sending for server validation…',
            succeeded: 'Validated by server',
            failed: 'Failed — will retry',
            'permanently-failed': 'Failed after retries — needs review',
            conflict: 'Rejected by server — needs review',
          };
          const color: 'default' | 'info' | 'success' | 'warning' | 'error' =
            item.status === 'succeeded' ? 'success'
              : item.status === 'conflict' || item.status === 'permanently-failed' ? 'error'
                : item.status === 'failed' ? 'warning'
                  : item.status === 'syncing' ? 'info' : 'default';
          return (
            <Box key={item.id}>
              <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                <Chip size="small" label={statusLabel[item.status]} color={color} variant="outlined" />
                <Typography variant="body2" fontWeight={600}>
                  {input?.utilityType ?? 'Reading'} · {input?.period ?? '—'} · {input?.reading ?? input?.readingMilli ?? '—'}
                </Typography>
              </Stack>
              <Typography variant="caption" color="text.secondary" component="div">
                Captured {dateFormat(item.occurredAt ?? item.createdAt, 'DD MMM YYYY HH:mm')}
                {item.attempts > 0 ? ` · attempts ${item.attempts}` : ''}
                {item.operationId ? ` · local ref ${item.operationId.slice(0, 8)}` : ''}
              </Typography>
              {item.lastError || item.conflictReason ? (
                <Typography variant="caption" color="error.main" component="div">
                  {item.conflictReason || item.lastError}
                </Typography>
              ) : null}
              {item.status === 'failed' || item.status === 'permanently-failed' || item.status === 'conflict' ? (
                <Stack direction="row" spacing={1} sx={{ mt: 0.75 }}>
                  <Button size="small" variant="outlined" onClick={() => onRetry(item.id)}>Retry</Button>
                  <Button size="small" color="warning" onClick={() => onDiscard(item.id)}>Discard local copy</Button>
                </Stack>
              ) : item.status === 'succeeded' ? (
                <Button size="small" sx={{ mt: 0.5 }} onClick={() => onDiscard(item.id)}>Remove from list</Button>
              ) : null}
            </Box>
          );
        })}
      </Stack>
    </Card>
  );
}

function CaptureReadingDialog({
  houseId,
  estateId,
  readings,
  onClose,
  onCaptured,
  onQueued,
}: {
  houseId: string;
  estateId: string | null;
  readings: UtilityReading[];
  onClose: () => void;
  onCaptured: (reused: boolean) => void;
  onQueued: () => void;
}) {
  const [utilityType, setUtilityType] = useState<UtilityType>('WATER');
  const [period, setPeriod] = useState(currentPeriod());
  const [kind, setKind] = useState<(typeof KINDS)[number]>('REGULAR');
  const [reading, setReading] = useState('');
  const [previousReading, setPreviousReading] = useState('');
  const [baselineReason, setBaselineReason] = useState<BaselineReason | ''>('');
  const [note, setNote] = useState('');
  const [key, setKey] = useState(() => newIdempotencyKey());
  const [error, setError] = useState<string | null>(null);
  const [queueing, setQueueing] = useState(false);
  const connectivity = useConnectivity();
  const canReachServer = connectivity.state === 'online' || connectivity.state === 'syncing' || connectivity.state === 'sync-error';

  const touch = () => setKey(newIdempotencyKey());
  const hasExisting = readings.some((r) => r.utilityType === utilityType);

  const buildInput = (): CaptureReadingInput => {
    const readingError = validateReadingInput(reading);
    if (readingError) throw new Error(readingError);
    if (previousReading.trim()) {
      const prevError = validateReadingInput(previousReading);
      if (prevError) throw new Error(`Previous reading: ${prevError}`);
    }
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) throw new Error('Period must use YYYY-MM format');
    const baselineError = validateBaselineForFirstReading(hasExisting, baselineReason);
    if (baselineError) throw new Error(baselineError);
    return {
      utilityType,
      period,
      reading: reading.trim(),
      previousReading: previousReading.trim() || undefined,
      kind,
      baselineReason: baselineReason || undefined,
      note: note.trim() || undefined,
      idempotencyKey: key,
      readingAt: new Date().toISOString(),
    };
  };

  const queueLocally = async (input: CaptureReadingInput) => {
    const marker = readLocalSessionMarker();
    const capturedAt = input.readingAt ?? new Date().toISOString();
    await enqueue({
      operationId: key,
      operation: 'capture-utility-reading',
      entity: houseId,
      identityKey: marker?.identityKey,
      userId: marker?.email ?? null,
      estateId,
      occurredAt: capturedAt,
      payload: {
        houseId,
        estateId,
        input: { ...input, readingAt: capturedAt },
        capturedAt,
      },
    });
    onQueued();
  };

  const mutation = useMutation({
    mutationFn: (input: CaptureReadingInput) => utilitiesApi.captureReading(houseId, input),
    onSuccess: (res) => onCaptured(res.reused),
    onError: (err) => {
      // A request that never reached the server can safely be saved locally
      // with the same idempotency key; the backend remains authoritative on sync.
      if (err instanceof ApiError && err.status === 0) {
        void (async () => {
          try {
            await queueLocally(buildInput());
          } catch (queueErr) {
            setError(apiErrorMessage(queueErr, 'Unable to save reading locally.'));
          }
        })();
        return;
      }
      setError(apiErrorMessage(err, 'Unable to record reading.'));
    },
  });

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>Capture meter reading</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          {error ? <Alert severity="error" role="alert">{error}</Alert> : null}
          {!canReachServer ? (
            <Alert severity="warning">
              You are offline. This reading will be saved on this device as an unapproved submission, not recorded on the server. It cannot be approved or billed until connectivity returns and the backend validates it.
            </Alert>
          ) : null}
          <Typography variant="body2" color="text.secondary">
            Enter readings as non-negative decimals with up to 3 decimal places. Consumption is computed and validated by the server.
          </Typography>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <Select
              value={utilityType}
              onChange={(e) => { setUtilityType(e.target.value as UtilityType); setBaselineReason(''); touch(); }}
              fullWidth
              inputProps={{ 'aria-label': 'Utility type' }}
            >
              <MenuItem value="WATER">Water (m³)</MenuItem>
              <MenuItem value="ELECTRICITY">Electricity (kWh)</MenuItem>
            </Select>
            <TextField
              label="Period"
              type="month"
              value={period}
              onChange={(e) => { setPeriod(e.target.value); touch(); }}
              InputLabelProps={{ shrink: true }}
              fullWidth
            />
          </Stack>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <Select
              value={kind}
              onChange={(e) => { setKind(e.target.value as (typeof KINDS)[number]); touch(); }}
              fullWidth
              inputProps={{ 'aria-label': 'Reading kind' }}
            >
              {KINDS.map((k) => <MenuItem key={k} value={k}>{k}</MenuItem>)}
            </Select>
            <Select
              value={baselineReason}
              displayEmpty
              onChange={(e) => { setBaselineReason(e.target.value as BaselineReason | ''); touch(); }}
              fullWidth
              inputProps={{ 'aria-label': 'Baseline reason' }}
            >
              <MenuItem value="">No baseline change</MenuItem>
              {BASELINE_REASONS.map((b) => <MenuItem key={b} value={b}>{b}</MenuItem>)}
            </Select>
          </Stack>
          {!hasExisting ? (
            <Alert severity="info">This is the first reading for {utilityType}; choose a baseline reason (for example INITIAL or MOVE_IN).</Alert>
          ) : null}
          <TextField
            label="Reading"
            value={reading}
            onChange={(e) => { setReading(e.target.value); touch(); }}
            required
            fullWidth
            helperText="Decimal value with up to 3 decimal places (e.g. 1234.567)"
            inputMode="decimal"
          />
          <TextField
            label="Previous reading (optional)"
            value={previousReading}
            onChange={(e) => { setPreviousReading(e.target.value); touch(); }}
            fullWidth
            helperText="Only send when overriding the baseline (for example METER_REPLACED); otherwise the server uses the previous approved reading."
            inputMode="decimal"
          />
          <TextField label="Note (optional)" value={note} onChange={(e) => { setNote(e.target.value); touch(); }} fullWidth />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button
          variant="contained"
          disabled={mutation.isPending || queueing || !reading.trim()}
          onClick={() => {
            setError(null);
            if (!canReachServer && connectivity.state !== 'syncing') {
              let input: CaptureReadingInput;
              try {
                input = buildInput();
              } catch (validationErr) {
                setError(apiErrorMessage(validationErr, 'Check the reading details.'));
                return;
              }
              setQueueing(true);
              void queueLocally(input)
                .catch((err) => setError(apiErrorMessage(err, 'Unable to save reading locally.')))
                .finally(() => setQueueing(false));
              return;
            }
            try {
              mutation.mutate(buildInput());
            } catch (validationErr) {
              setError(apiErrorMessage(validationErr, 'Check the reading details.'));
            }
          }}
        >
          {mutation.isPending || queueing
            ? 'Saving…'
            : canReachServer
              ? 'Record reading'
              : 'Save reading offline'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function RejectReadingDialog({
  reading,
  onClose,
  onRejected,
}: {
  reading: UtilityReading;
  onClose: () => void;
  onRejected: () => void;
}) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const mutation = useMutation({
    mutationFn: () => utilitiesApi.rejectReading(reading._id, { reason: reason.trim() || undefined }),
    onSuccess: onRejected,
    onError: (err) => setError(apiErrorMessage(err, 'Unable to reject reading.')),
  });
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle>Reject reading</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          {error ? <Alert severity="error">{error}</Alert> : null}
          <Typography variant="body2" color="text.secondary">
            {reading.period} · {reading.utilityType} · {formatMilliFixed(reading.readingMilli)}
          </Typography>
          <TextField
            label="Reason (optional)"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            multiline
            minRows={2}
            fullWidth
            inputProps={{ maxLength: 500 }}
          />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button color="warning" variant="contained" disabled={mutation.isPending} onClick={() => { setError(null); mutation.mutate(); }}>
          {mutation.isPending ? 'Rejecting…' : 'Reject reading'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function CorrectReadingDialog({
  reading,
  onClose,
  onCorrected,
}: {
  reading: UtilityReading;
  onClose: () => void;
  onCorrected: () => void;
}) {
  const [corrected, setCorrected] = useState('');
  const [previousReading, setPreviousReading] = useState('');
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [key, setKey] = useState(() => newIdempotencyKey());
  const [error, setError] = useState<string | null>(null);
  const touch = () => setKey(newIdempotencyKey());

  const mutation = useMutation({
    mutationFn: () => {
      const readingError = validateReadingInput(corrected);
      if (readingError) throw new Error(readingError);
      if (previousReading.trim()) {
        const prevError = validateReadingInput(previousReading);
        if (prevError) throw new Error(`Previous reading: ${prevError}`);
      }
      return utilitiesApi.correctReading(reading._id, {
        reading: corrected.trim(),
        previousReading: previousReading.trim() || undefined,
        reason: reason.trim() || undefined,
        note: note.trim() || undefined,
        idempotencyKey: key,
      });
    },
    onSuccess: onCorrected,
    onError: (err) => setError(apiErrorMessage(err, 'Unable to record correction.')),
  });

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>Correct reading</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          {error ? <Alert severity="error">{error}</Alert> : null}
          <Alert severity="info">
            The original reading is retained. A new CORRECTION reading is recorded and must be approved before billing uses it.
          </Alert>
          <Typography variant="body2" color="text.secondary">
            Original: {reading.period} · {reading.utilityType} · {formatMilliFixed(reading.readingMilli)} {utilityUnit(reading.utilityType)}
          </Typography>
          <TextField
            label="Corrected reading"
            value={corrected}
            onChange={(e) => { setCorrected(e.target.value); touch(); }}
            required
            fullWidth
            helperText="Decimal value with up to 3 decimal places"
            inputMode="decimal"
          />
          <TextField
            label="Previous reading (optional)"
            value={previousReading}
            onChange={(e) => { setPreviousReading(e.target.value); touch(); }}
            fullWidth
            inputMode="decimal"
          />
          <TextField label="Reason" value={reason} onChange={(e) => { setReason(e.target.value); touch(); }} fullWidth inputProps={{ maxLength: 500 }} />
          <TextField label="Note (optional)" value={note} onChange={(e) => { setNote(e.target.value); touch(); }} fullWidth />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" disabled={mutation.isPending || !corrected.trim()} onClick={() => { setError(null); mutation.mutate(); }}>
          {mutation.isPending ? 'Recording…' : 'Record correction'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
