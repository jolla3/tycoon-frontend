'use client';

// Estate utility rate management and metered/manual utility billing
// preview/finalize. All amounts, consumption and effective-rate resolution are
// computed by the backend; this UI only validates decimal input shape and
// renders server results without re-summing or re-calculating charges.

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
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import { Calculator, Gauge } from 'lucide-react';
import {
  utilitiesApi,
  type UtilityPreviewResult,
  type UtilityRate,
  type UtilityType,
} from '@/lib/api/utilities';
import { ApiError, newIdempotencyKey } from '@/lib/api/client';
import { formatCents } from '@/lib/formatting/currency';
import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import {
  formatMilliFixed,
  formatRatePerUnit,
  parseMoneyToCents,
  utilityUnit,
  validateRateInput,
} from './utility-format';

function currentPeriod(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

const PERIOD_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

export function UtilityRatesCard({
  estateId,
  canManage = false,
}: {
  estateId: string;
  canManage?: boolean;
}) {
  const qc = useQueryClient();
  const [dialogRate, setDialogRate] = useState<UtilityRate | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [createType, setCreateType] = useState<UtilityType>('WATER');

  const ratesQuery = useQuery({
    queryKey: ['utilities', 'rates', estateId],
    queryFn: () => utilitiesApi.listRates({ estateId }),
    enabled: Boolean(estateId),
  });

  const rates = useMemo(
    () => [...(ratesQuery.data ?? [])].sort((a, b) =>
      a.effectiveFromPeriod !== b.effectiveFromPeriod
        ? (a.effectiveFromPeriod < b.effectiveFromPeriod ? 1 : -1)
        : (b.version ?? 0) - (a.version ?? 0)
    ),
    [ratesQuery.data]
  );

  return (
    <Card sx={{ p: 2 }}>
      <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} spacing={1.5} useFlexGap>
        <Box>
          <Typography variant="subtitle2">Utility rates</Typography>
          <Typography variant="caption" color="text.secondary">
            Append-only, effective-dated estate rates. Billing uses the latest version starting on or before the billing period.
            Recording a new version never changes historical charges.
          </Typography>
        </Box>
        {canManage ? (
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ flexShrink: 0 }}>
            <Button
              size="small"
              variant="outlined"
              sx={{ whiteSpace: 'nowrap' }}
              onClick={() => { setCreateType('WATER'); setCreateOpen(true); }}
            >
              New water rate
            </Button>
            <Button
              size="small"
              variant="contained"
              sx={{ whiteSpace: 'nowrap' }}
              onClick={() => { setCreateType('ELECTRICITY'); setCreateOpen(true); }}
            >
              New electricity rate
            </Button>
          </Stack>
        ) : null}
      </Stack>

      {ratesQuery.isError ? (
        <Alert severity="error" sx={{ mt: 1.5 }}>
          {ratesQuery.error instanceof ApiError ? ratesQuery.error.message : 'Unable to load utility rates.'}
        </Alert>
      ) : null}

      {!ratesQuery.isLoading && ratesQuery.data && rates.length === 0 ? (
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>
          No rates recorded for this estate yet. Metered billing cannot be finalized without an effective rate for the period.
        </Typography>
      ) : null}

      {rates.length > 0 ? (
        <TableContainer sx={{ mt: 1.5 }}>
          <Table size="small" aria-label="Utility rates">
            <TableHead>
              <TableRow>
                <TableCell>Utility</TableCell>
                <TableCell align="right">Rate per unit</TableCell>
                <TableCell>Effective from</TableCell>
                <TableCell align="right">Version</TableCell>
                <TableCell>Note</TableCell>
                {canManage ? <TableCell align="right">Actions</TableCell> : null}
              </TableRow>
            </TableHead>
            <TableBody>
              {rates.map((r) => (
                <TableRow key={r._id}>
                  <TableCell>
                    <Stack direction="row" spacing={0.5} alignItems="center">
                      <Typography variant="body2" fontWeight={600}>{r.utilityType}</Typography>
                      <Typography variant="caption" color="text.secondary">({utilityUnit(r.utilityType)})</Typography>
                    </Stack>
                  </TableCell>
                  <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                    {formatRatePerUnit(r.rateMilliCentsPerUnit)}
                  </TableCell>
                  <TableCell>{r.effectiveFromPeriod}</TableCell>
                  <TableCell align="right">{r.version}</TableCell>
                  <TableCell>{r.note || '—'}</TableCell>
                  {canManage ? (
                    <TableCell align="right">
                      <Button size="small" onClick={() => setDialogRate(r)}>Record new version</Button>
                    </TableCell>
                  ) : null}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      ) : null}

      {createOpen ? (
        <RateVersionDialog
          estateId={estateId}
          utilityType={createType}
          onClose={() => setCreateOpen(false)}
          onSaved={() => {
            setCreateOpen(false);
            void qc.invalidateQueries({ queryKey: ['utilities', 'rates', estateId] });
          }}
        />
      ) : null}

      {dialogRate ? (
        <RateVersionDialog
          estateId={estateId}
          utilityType={dialogRate.utilityType}
          rateId={dialogRate._id}
          initialPeriod={dialogRate.effectiveFromPeriod}
          onClose={() => setDialogRate(null)}
          onSaved={() => {
            setDialogRate(null);
            void qc.invalidateQueries({ queryKey: ['utilities', 'rates', estateId] });
          }}
        />
      ) : null}
    </Card>
  );
}

function RateVersionDialog({
  estateId,
  utilityType,
  rateId,
  initialPeriod,
  onClose,
  onSaved,
}: {
  estateId: string;
  utilityType: UtilityType;
  rateId?: string;
  initialPeriod?: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [period, setPeriod] = useState(initialPeriod ?? currentPeriod());
  const [rate, setRate] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: () => {
      if (!PERIOD_RE.test(period)) throw new Error('Effective period must use YYYY-MM');
      const rateError = validateRateInput(rate);
      if (rateError) throw new Error(rateError);
      if (rateId) {
        return utilitiesApi.updateRate(rateId, { rate: rate.trim(), effectiveFromPeriod: period, note: note.trim() || undefined });
      }
      return utilitiesApi.createRate({
        estateId,
        utilityType,
        rate: rate.trim(),
        effectiveFromPeriod: period,
        note: note.trim() || undefined,
      });
    },
    onSuccess: onSaved,
    onError: (err) => setError(err instanceof ApiError || err instanceof Error ? err.message : 'Unable to record rate.'),
  });

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle>{rateId ? 'Record new rate version' : `New ${utilityType.toLowerCase()} rate`}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          {error ? <Alert severity="error">{error}</Alert> : null}
          <Alert severity="info">
            Rate is in KES per {utilityUnit(utilityType)} with up to 5 decimal places. Existing versions are never changed;
            this appends a new version effective from the chosen month.
          </Alert>
          <TextField
            label="Effective from period"
            type="month"
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
            InputLabelProps={{ shrink: true }}
            required
            fullWidth
          />
          <TextField
            label={`Rate (KES per ${utilityUnit(utilityType)})`}
            value={rate}
            onChange={(e) => setRate(e.target.value)}
            helperText="Decimal with up to 5 places, greater than zero (for example 4.50)"
            inputMode="decimal"
            required
            fullWidth
          />
          <TextField
            label="Note (optional)"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            fullWidth
            inputProps={{ maxLength: 500 }}
          />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button
          variant="contained"
          disabled={save.isPending || !rate.trim() || !PERIOD_RE.test(period)}
          onClick={() => { setError(null); save.mutate(); }}
        >
          {save.isPending ? 'Recording…' : 'Record rate version'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

/**
 * Estate-level utility preview and finalization. Preview is read-only and
 * shows server-computed consumption/charge lines, conflicts and missing data.
 * Finalize creates charge rows and statement revisions through the backend.
 */
export function EstateUtilityBillingPanel({
  estateId,
  canManage = false,
}: {
  estateId: string;
  canManage?: boolean;
}) {
  const qc = useQueryClient();
  const [period, setPeriod] = useState(currentPeriod());
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const validPeriod = PERIOD_RE.test(period);

  const preview = useQuery({
    queryKey: ['utilities', 'preview', estateId, period],
    queryFn: () => utilitiesApi.preview({ estateId, period }),
    enabled: Boolean(estateId) && validPeriod,
    retry: false,
  });

  const finalize = useMutation({
    mutationFn: () => utilitiesApi.finalize({ estateId, period }),
    onSuccess: (res) => {
      setErr(null);
      setConfirmOpen(false);
      setNotice(
        `Utility billing finalized for ${res.period}: ${res.created} charge(s) created, ${res.reused} reused, ${res.conflicts.length} conflict(s). ` +
        (res.statements.length ? `${res.statements.length} statement revision(s) issued.` : 'No statement revision was needed.')
      );
      void qc.invalidateQueries({ queryKey: ['utilities'] });
      void qc.invalidateQueries({ queryKey: ['estate-workspace', estateId] });
      void qc.invalidateQueries({ queryKey: ['house-billing-account'] });
      void qc.invalidateQueries({ queryKey: ['reports'] });
    },
    onError: (e) => {
      setConfirmOpen(false);
      setErr(e instanceof ApiError ? e.message : 'Unable to finalize utility billing.');
    },
  });

  const data: UtilityPreviewResult | undefined = preview.data;

  return (
    <Stack spacing={2}>
      <Card sx={{ p: 2 }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'flex-end' }} spacing={1.5} useFlexGap flexWrap="wrap">
          <Box sx={{ minWidth: 0, flex: '1 1 320px' }}>
            <Typography variant="subtitle2">Metered utility billing preview</Typography>
            <Typography variant="caption" color="text.secondary">
              Shows server-computed lines from approved readings and effective rates for this estate. Fixed and manual utility
              lines are reported separately; missing readings or rates are shown as unresolved, never estimated.
            </Typography>
          </Box>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} alignItems={{ sm: 'center' }} sx={{ flexShrink: 0 }}>
            <TextField
              size="small"
              label="Billing period"
              type="month"
              value={period}
              onChange={(e) => { setPeriod(e.target.value); setNotice(null); setErr(null); }}
              InputLabelProps={{ shrink: true }}
              error={!validPeriod}
              helperText={!validPeriod ? 'Use YYYY-MM' : undefined}
              sx={{ width: { xs: '100%', sm: 210 } }}
            />
            {canManage ? (
              <Button
                variant="contained"
                startIcon={<Calculator size={16} />}
                disabled={!data || finalize.isPending || !validPeriod}
                onClick={() => setConfirmOpen(true)}
              >
                Finalize utilities
              </Button>
            ) : null}
          </Stack>
        </Stack>
        {err ? <Alert severity="error" sx={{ mt: 1.5 }} role="alert">{err}</Alert> : null}
        {notice ? <Alert severity="success" sx={{ mt: 1.5 }} onClose={() => setNotice(null)}>{notice}</Alert> : null}
        {!canManage ? (
          <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1 }}>
            Only owners and administrators can finalize utility billing.
          </Typography>
        ) : null}
      </Card>

      {preview.isLoading ? (
        <Card sx={{ p: 2 }} aria-busy="true"><Typography variant="body2" color="text.secondary">Loading preview…</Typography></Card>
      ) : null}
      {preview.isError ? (
        <Alert severity="error">
          {preview.error instanceof ApiError ? preview.error.message : 'Unable to load utility preview.'}
        </Alert>
      ) : null}

      {data ? (
        <>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} flexWrap="wrap" useFlexGap>
            <SummaryTile label="Chargeable total" value={formatCents(data.totals.chargeableCents)} />
            <SummaryTile label="Fixed utility lines" value={`${formatCents(data.totals.fixedCents)} · ${data.totals.fixedLineCount}`} />
            <SummaryTile label="Manual utility lines" value={String(data.totals.manualLineCount)} />
            <SummaryTile
              label="Water consumption"
              value={`${formatMilliFixed(data.totals.waterConsumptionMilli)} ${utilityUnit('WATER')}`}
            />
            <SummaryTile
              label="Electricity consumption"
              value={`${formatMilliFixed(data.totals.electricityConsumptionMilli)} ${utilityUnit('ELECTRICITY')}`}
            />
            <SummaryTile label="Missing readings" value={String(data.totals.missingReadingCount)} />
            <SummaryTile label="Missing rates" value={String(data.totals.missingRateCount)} />
            <SummaryTile label="Conflicts" value={String(data.totals.conflictCount)} />
          </Stack>

          {data.totals.conflictCount > 0 ? (
            <Alert severity="warning">
              {data.totals.conflictCount} line(s) conflict with existing charges. Resolve those before finalizing; existing charges are never overwritten.
            </Alert>
          ) : null}

          <Card>
            <Box sx={{ px: 2, pt: 2 }}>
              <Typography variant="subtitle2">Preview lines</Typography>
              <Typography variant="caption" color="text.secondary">
                {data.lines.length} line(s) for {data.estateName} · {data.period}
              </Typography>
            </Box>
            <TableContainer>
              <Table size="small" aria-label="Utility billing preview lines">
                <TableHead>
                  <TableRow>
                    <TableCell>House</TableCell>
                    <TableCell>Utility</TableCell>
                    <TableCell>Method</TableCell>
                    <TableCell align="right">Consumption</TableCell>
                    <TableCell align="right">Rate</TableCell>
                    <TableCell align="right">Charge</TableCell>
                    <TableCell>Status</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {data.lines.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={7}>
                        <Typography variant="body2" color="text.secondary">No utility lines for this period.</Typography>
                      </TableCell>
                    </TableRow>
                  ) : null}
                  {data.lines.map((l, idx) => (
                    <TableRow key={`${l.houseId}:${l.tenancyId}:${l.utilityType}:${idx}`}>
                      <TableCell>{l.houseNumber}</TableCell>
                      <TableCell>{l.utilityType}</TableCell>
                      <TableCell>{l.billingMethod}</TableCell>
                      <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                        {l.consumptionMilli != null
                          ? `${formatMilliFixed(l.consumptionMilli)} ${utilityUnit(l.utilityType, l.unitLabel)}`
                          : '—'}
                      </TableCell>
                      <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                        {l.rateMilliCentsPerUnit != null ? formatRatePerUnit(l.rateMilliCentsPerUnit) : '—'}
                      </TableCell>
                      <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                        {l.chargeCents != null ? formatCents(l.chargeCents) : l.amountDueCents != null ? formatCents(l.amountDueCents) : '—'}
                      </TableCell>
                      <TableCell>
                        <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
                          {l.alreadyBilled ? <Chip size="small" label="Already billed" color="success" variant="outlined" /> : null}
                          {l.conflict ? <Chip size="small" label={`Conflict: ${l.conflict.code ?? 'existing'}`} color="error" variant="outlined" /> : null}
                          {l.requiresManualCharge ? <Chip size="small" label="Manual charge needed" color="warning" variant="outlined" /> : null}
                          {l.chargeable && !l.alreadyBilled && !l.conflict ? <Chip size="small" label="Ready" color="primary" variant="outlined" /> : null}
                          {!l.chargeable && !l.requiresManualCharge && !l.conflict && !l.alreadyBilled ? (
                            <Typography variant="caption" color="text.secondary">Not chargeable</Typography>
                          ) : null}
                        </Stack>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </Card>

          {data.missingReadings.length > 0 ? (
            <Alert severity="warning">
              {data.missingReadings.length} missing approved reading(s). Capture and approve readings before finalizing metered lines.
            </Alert>
          ) : null}
          {data.missingRates.length > 0 ? (
            <Alert severity="warning">
              {data.missingRates.length} missing effective rate(s). Record a utility rate for this estate before finalizing.
            </Alert>
          ) : null}
        </>
      ) : null}

      <ConfirmDialog
        open={confirmOpen}
        title={`Finalize utility billing for ${period}?`}
        description={
          <Stack spacing={1}>
            <Typography variant="body2">
              This creates meter-based and manual utility charges for chargeable lines and issues statement revisions.
              It is safe to run again; existing charges are reused and never overwritten.
            </Typography>
            {data ? (
              <Typography variant="body2" color="text.secondary">
                Chargeable total: {formatCents(data.totals.chargeableCents)} across {data.totals.lineCount} line(s).
              </Typography>
            ) : null}
          </Stack>
        }
        confirmLabel="Finalize utility charges"
        confirming={finalize.isPending}
        onConfirm={() => finalize.mutate()}
        onClose={() => setConfirmOpen(false)}
      />
    </Stack>
  );
}

function SummaryTile({ label, value }: { label: string; value: string }) {
  return (
    <Card sx={{ p: 1.5, minWidth: 150, flex: '1 1 150px' }}>
      <Typography variant="caption" color="text.secondary">{label}</Typography>
      <Typography fontWeight={600} sx={{ fontVariantNumeric: 'tabular-nums' }}>{value}</Typography>
    </Card>
  );
}

/** Manual utility assessment for a house (owner/admin). */
export function ManualUtilityChargeButton({
  houseId,
  defaultPeriod,
  onDone,
}: {
  houseId: string;
  defaultPeriod?: string;
  onDone?: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outlined" size="small" startIcon={<Gauge size={14} />} onClick={() => setOpen(true)}>
        Add manual utility charge
      </Button>
      {open ? (
        <ManualUtilityChargeDialog
          houseId={houseId}
          defaultPeriod={defaultPeriod}
          onClose={() => setOpen(false)}
          onDone={() => { setOpen(false); onDone?.(); }}
        />
      ) : null}
    </>
  );
}

function ManualUtilityChargeDialog({
  houseId,
  defaultPeriod,
  onClose,
  onDone,
}: {
  houseId: string;
  defaultPeriod?: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const [utilityType, setUtilityType] = useState<UtilityType>('WATER');
  const [period, setPeriod] = useState(defaultPeriod && PERIOD_RE.test(defaultPeriod) ? defaultPeriod : currentPeriod());
  const [amountKes, setAmountKes] = useState('');
  const [description, setDescription] = useState('');
  const [note, setNote] = useState('');
  const [key, setKey] = useState(() => newIdempotencyKey());
  const [error, setError] = useState<string | null>(null);

  const touch = () => setKey(newIdempotencyKey());

  const create = useMutation({
    mutationFn: () => {
      if (!PERIOD_RE.test(period)) throw new Error('Period must use YYYY-MM');
      const parsed = parseMoneyToCents(amountKes, { field: 'Amount' });
      if (parsed.error || parsed.cents === null) throw new Error(parsed.error ?? 'Enter a valid amount');
      return utilitiesApi.createManualCharge(houseId, {
        utilityType,
        period,
        amountCents: parsed.cents,
        description: description.trim() || undefined,
        note: note.trim() || undefined,
        idempotencyKey: key,
      }, key);
    },
    onSuccess: onDone,
    onError: (err) => setError(err instanceof ApiError || err instanceof Error ? err.message : 'Unable to create manual utility charge.'),
  });

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>Manual utility charge</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          {error ? <Alert severity="error">{error}</Alert> : null}
          <Alert severity="info">
            Use this only when an authorised manual assessment is appropriate (for example no approved reading exists).
            The charge records the MANUAL method, entered amount, author and note. The backend remains the financial source of truth.
          </Alert>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <Select
              value={utilityType}
              onChange={(e) => { setUtilityType(e.target.value as UtilityType); touch(); }}
              fullWidth
              inputProps={{ 'aria-label': 'Utility type' }}
            >
              <MenuItem value="WATER">Water</MenuItem>
              <MenuItem value="ELECTRICITY">Electricity</MenuItem>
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
          <TextField
            label="Amount (KES)"
            value={amountKes}
            onChange={(e) => { setAmountKes(e.target.value); touch(); }}
            helperText="Positive amount with at most 2 decimal places"
            inputMode="decimal"
            required
            fullWidth
          />
          <TextField
            label="Description (optional)"
            value={description}
            onChange={(e) => { setDescription(e.target.value); touch(); }}
            fullWidth
            inputProps={{ maxLength: 120 }}
          />
          <TextField
            label="Reason / note (optional)"
            value={note}
            onChange={(e) => { setNote(e.target.value); touch(); }}
            multiline
            minRows={2}
            fullWidth
            inputProps={{ maxLength: 500 }}
          />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button
          variant="contained"
          disabled={create.isPending || !amountKes.trim()}
          onClick={() => { setError(null); create.mutate(); }}
        >
          {create.isPending ? 'Saving…' : 'Create manual charge'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
