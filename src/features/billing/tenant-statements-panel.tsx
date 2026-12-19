'use client';

// Tenant billing statements (immutable revisions with live paid/balance
// overlay) and append-only charge adjustments. All totals are rendered exactly
// as returned by the backend; this panel never re-sums or recalculates them.

import { useState } from 'react';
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
  Divider,
  MenuItem,
  Select,
  Skeleton,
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
import { ReceiptText } from 'lucide-react';
import {
  ADJUSTMENT_REASON_LABELS,
  statementsApi,
  type AdjustmentDirection,
  type AdjustmentReasonCode,
  type BillingStatementView,
  type StatementLine,
} from '@/lib/api/statements';
import { ApiError, newIdempotencyKey } from '@/lib/api/client';
import { formatCents, formatMaybeCents } from '@/lib/formatting/currency';
import { dateFormat } from '@/lib/dates/period';
import { EmptyState } from '@/components/feedback/empty-state';
import {
  adjustmentEffectLabel,
  adjustmentReasonLabel,
  canAdjustCharge,
  normalizeAdjustments,
  statementRevisionLabel,
  statementSourceLabel,
} from './statement-view';
import { parseMoneyToCents } from '@/features/utilities/utility-format';

export function TenantStatementsPanel({
  tenantId,
  canManage,
}: {
  tenantId: string;
  canManage: boolean;
}) {
  const [adjustLine, setAdjustLine] = useState<StatementLine | null>(null);
  const query = useQuery({
    queryKey: ['tenant-statements', tenantId],
    queryFn: () => statementsApi.listForTenant(tenantId),
    enabled: Boolean(tenantId),
  });

  if (query.isLoading) {
    return (
      <Card sx={{ p: 2 }}>
        <Skeleton height={32} width="30%" />
        <Skeleton height={120} sx={{ mt: 1 }} />
      </Card>
    );
  }
  if (query.isError) {
    return (
      <Alert severity="error" role="alert">
        {query.error instanceof ApiError ? query.error.message : 'Unable to load billing statements.'}
      </Alert>
    );
  }
  const data = query.data;
  if (!data || data.items.length === 0) {
    return (
      <Card sx={{ p: 2 }}>
        <EmptyState
          icon={ReceiptText}
          title="No billing statements yet"
          description="A statement appears when a period has rent or utility charges. Derived views are shown until an immutable revision is issued."
        />
      </Card>
    );
  }

  return (
    <Stack spacing={2}>
      {data.items.map((view) => (
        <StatementCard
          key={`${view.tenancyId}:${view.period}`}
          view={view}
          canManage={canManage}
          onAdjust={setAdjustLine}
        />
      ))}
      {adjustLine ? (
        <AdjustChargeDialog
          tenantId={tenantId}
          line={adjustLine}
          onClose={() => setAdjustLine(null)}
        />
      ) : null}
    </Stack>
  );
}

function StatementCard({
  view,
  canManage,
  onAdjust,
}: {
  view: BillingStatementView;
  canManage: boolean;
  onAdjust: (line: StatementLine) => void;
}) {
  return (
    <Card sx={{ p: 2 }}>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} justifyContent="space-between" sx={{ mb: 1 }}>
        <Box>
          <Typography variant="h6" component="h3">{view.period}</Typography>
          <Typography variant="body2" color="text.secondary">
            {statementRevisionLabel(view)}
            {view.dueDate ? ` · Due ${dateFormat(view.dueDate, 'DD MMM YYYY')}` : ''}
          </Typography>
        </Box>
        <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
          <Chip
            size="small"
            label={view.status}
            color={view.status === 'SETTLED' ? 'success' : 'warning'}
            variant="outlined"
          />
          {view.persisted ? (
            <Chip size="small" label={`Issued ${view.issuedAt ? dateFormat(view.issuedAt, 'DD MMM YYYY') : ''}`} variant="outlined" />
          ) : (
            <Chip size="small" label="Derived view" variant="outlined" />
          )}
        </Stack>
      </Stack>
      <Alert severity={view.persisted ? 'info' : 'warning'} sx={{ mb: 1.5 }}>
        {statementSourceLabel(view)}
      </Alert>
      <Stack direction="row" spacing={2} flexWrap="wrap" useFlexGap sx={{ mb: 1.5 }}>
        <SummaryFigure label="Billed" value={formatMaybeCents(view.totals.billedCents)} />
        <SummaryFigure label="Adjustments" value={formatMaybeCents(view.totals.adjustmentsCents)} />
        <SummaryFigure label="Net due" value={formatMaybeCents(view.totals.netDueCents)} />
        <SummaryFigure label="Paid" value={formatMaybeCents(view.totals.paidCents)} />
        <SummaryFigure label="Balance" value={formatMaybeCents(view.totals.balanceCents)} strong />
      </Stack>

      <TableContainer sx={{ overflowX: 'auto' }}>
        <Table size="small" aria-label={`Statement lines for ${view.period}`}>
          <TableHead>
            <TableRow>
              <TableCell>Charge</TableCell>
              <TableCell>Method</TableCell>
              <TableCell align="right">Due</TableCell>
              <TableCell align="right">Adjustments</TableCell>
              <TableCell align="right">Net due</TableCell>
              <TableCell align="right">Paid</TableCell>
              <TableCell align="right">Balance</TableCell>
              <TableCell align="right">Status</TableCell>
              {canManage ? <TableCell align="right">Action</TableCell> : null}
            </TableRow>
          </TableHead>
          <TableBody>
            {view.lineItems.map((line, idx) => (
              <TableRow key={`${line.rentChargeId}:${idx}`}>
                <TableCell>
                  <Typography variant="body2" fontWeight={600}>{line.description || line.chargeType}</Typography>
                  {line.calculationText ? (
                    <Typography variant="caption" color="text.secondary" component="div">{line.calculationText}</Typography>
                  ) : null}
                </TableCell>
                <TableCell>{line.billingMethod}</TableCell>
                <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{formatCents(line.amountDueCents)}</TableCell>
                <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{formatCents(line.adjustmentCents)}</TableCell>
                <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{formatCents(line.netDueCents)}</TableCell>
                <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{formatCents(line.paidCents)}</TableCell>
                <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{formatCents(line.balanceCents)}</TableCell>
                <TableCell align="right">{line.status ?? '—'}</TableCell>
                {canManage ? (
                  <TableCell align="right">
                    {canAdjustCharge(line) ? (
                      <Button size="small" variant="outlined" onClick={() => onAdjust(line)}>
                        Adjust
                      </Button>
                    ) : (
                      <Typography variant="caption" color="text.secondary">Cancelled</Typography>
                    )}
                  </TableCell>
                ) : null}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>

      {view.adjustments.length > 0 ? (
        <Box sx={{ mt: 1.5 }}>
          <Typography variant="subtitle2" component="h4" gutterBottom>Adjustments on this statement</Typography>
          <Stack spacing={0.5} divider={<Divider />}>
            {normalizeAdjustments(view.adjustments).map((adj) => (
              <Box key={adj.id || `${adj.direction}:${adj.amountCents}:${adj.createdAt ?? ''}`}>
                <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap alignItems="center">
                  <Chip
                    size="small"
                    label={adj.direction}
                    color={adj.direction === 'DEBIT' ? 'warning' : 'info'}
                    variant="outlined"
                  />
                  <Typography variant="body2" fontWeight={600}>{formatCents(adj.amountCents)}</Typography>
                  <Typography variant="body2">{adjustmentReasonLabel(adj.reasonCode)}</Typography>
                </Stack>
                <Typography variant="caption" color="text.secondary" component="div">
                  {adjustmentEffectLabel(adj.direction)}
                  {adj.creditCarryCents > 0 ? ` · ${formatCents(adj.creditCarryCents)} carried to tenant credit` : ''}
                  {adj.createdAt ? ` · ${dateFormat(adj.createdAt, 'DD MMM YYYY')}` : ''}
                  {adj.note ? ` · ${adj.note}` : ''}
                </Typography>
              </Box>
            ))}
          </Stack>
        </Box>
      ) : null}

      {view.revisions.length > 1 ? (
        <Box sx={{ mt: 1.5 }}>
          <Typography variant="subtitle2" component="h4" gutterBottom>Revision history</Typography>
          <Stack spacing={0.5}>
            {view.revisions.map((rev) => (
              <Typography key={rev.id} variant="body2" color="text.secondary">
                Revision {rev.revision}
                {rev.reason ? ` · ${rev.reason}` : ''}
                {rev.issuedAt ? ` · ${dateFormat(rev.issuedAt, 'DD MMM YYYY')}` : ''}
                {rev.totals ? ` · Net due ${formatCents(rev.totals.netDueCents)}, paid ${formatCents(rev.totals.paidCents)}, balance ${formatCents(rev.totals.balanceCents)}` : ''}
              </Typography>
            ))}
          </Stack>
        </Box>
      ) : null}
    </Card>
  );
}

function SummaryFigure({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <Box sx={{ minWidth: 110 }}>
      <Typography variant="caption" color="text.secondary">{label}</Typography>
      <Typography variant="body1" fontWeight={strong ? 700 : 500} sx={{ fontVariantNumeric: 'tabular-nums' }}>
        {value}
      </Typography>
    </Box>
  );
}

function AdjustChargeDialog({
  tenantId,
  line,
  onClose,
}: {
  tenantId: string;
  line: StatementLine;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [direction, setDirection] = useState<AdjustmentDirection>('CREDIT');
  const [amount, setAmount] = useState('');
  const [reasonCode, setReasonCode] = useState<AdjustmentReasonCode>('BILLING_CORRECTION');
  const [note, setNote] = useState('');
  const [idempotencyKey] = useState(() => newIdempotencyKey());
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const existing = useQuery({
    queryKey: ['charge-adjustments', line.rentChargeId],
    queryFn: () => statementsApi.listAdjustments(line.rentChargeId),
  });

  const create = useMutation({
    mutationFn: () => {
      const parsed = parseMoneyToCents(amount, { field: 'Adjustment amount' });
      if (parsed.error || parsed.cents === null) throw new Error(parsed.error ?? 'Enter a valid amount');
      return statementsApi.createAdjustment(line.rentChargeId, {
        direction,
        amountCents: parsed.cents,
        reasonCode,
        note: note.trim() || undefined,
        idempotencyKey,
      });
    },
    onSuccess: (result) => {
      setError(null);
      setSuccess(
        result.reused
          ? 'This adjustment was already applied (idempotent retry).'
          : result.statement
            ? `Adjustment applied. Statement revision ${result.statement.revision} issued.`
            : 'Adjustment applied.',
      );
      qc.invalidateQueries({ queryKey: ['charge-adjustments', line.rentChargeId] });
      qc.invalidateQueries({ queryKey: ['tenant-statements', tenantId] });
      qc.invalidateQueries({ queryKey: ['tenant', tenantId] });
      qc.invalidateQueries({ queryKey: ['reports'] });
      setAmount('');
      setNote('');
    },
    onError: (err) => {
      setSuccess(null);
      setError(err instanceof ApiError ? err.message : err instanceof Error ? err.message : 'Unable to apply adjustment.');
    },
  });

  const adjustments = normalizeAdjustments(existing.data);

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm" aria-labelledby="adjust-charge-title">
      <DialogTitle id="adjust-charge-title">
        Adjust charge — {line.description || line.chargeType}
      </DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          {error ? <Alert severity="error" role="alert">{error}</Alert> : null}
          {success ? <Alert severity="success" role="status">{success}</Alert> : null}
          <Alert severity="info">
            {adjustmentEffectLabel(direction)}. Adjustments are append-only and never create a cash receipt or payment allocation.
          </Alert>
          <Typography variant="body2" color="text.secondary">
            Charge balance: {formatCents(line.balanceCents)} · Net due: {formatCents(line.netDueCents)}
          </Typography>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography variant="caption" color="text.secondary" component="label" htmlFor="adj-direction">
                Direction
              </Typography>
              <Select
                id="adj-direction"
                size="small"
                fullWidth
                value={direction}
                onChange={(e) => setDirection(e.target.value as AdjustmentDirection)}
                inputProps={{ 'aria-label': 'Adjustment direction' }}
              >
                <MenuItem value="DEBIT">DEBIT — increase amount due</MenuItem>
                <MenuItem value="CREDIT">CREDIT — reduce current balance</MenuItem>
              </Select>
            </Box>
            <TextField
              label="Amount (KES)"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              size="small"
              sx={{ flex: 1, minWidth: 0 }}
              inputProps={{ inputMode: 'decimal', 'aria-label': 'Adjustment amount in KES' }}
              required
            />
          </Stack>
          <Box>
            <Typography variant="caption" color="text.secondary" component="label" htmlFor="adj-reason">
              Reason
            </Typography>
            <Select
              id="adj-reason"
              size="small"
              fullWidth
              value={reasonCode}
              onChange={(e) => setReasonCode(e.target.value as AdjustmentReasonCode)}
              inputProps={{ 'aria-label': 'Adjustment reason' }}
            >
              {(Object.keys(ADJUSTMENT_REASON_LABELS) as AdjustmentReasonCode[]).map((code) => (
                <MenuItem key={code} value={code}>{ADJUSTMENT_REASON_LABELS[code]}</MenuItem>
              ))}
            </Select>
          </Box>
          <TextField
            label="Note (optional)"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            size="small"
            fullWidth
            multiline
            minRows={2}
            inputProps={{ maxLength: 500, 'aria-label': 'Adjustment note' }}
          />
          <Box>
            <Typography variant="subtitle2" component="h4" gutterBottom>Existing adjustments for this charge</Typography>
            {existing.isLoading ? <Skeleton height={40} /> : null}
            {existing.isError ? (
              <Typography variant="body2" color="error.main" role="alert">
                {existing.error instanceof ApiError ? existing.error.message : 'Unable to load charge adjustments.'}
              </Typography>
            ) : null}
            {!existing.isLoading && !existing.isError && adjustments.length === 0 ? (
              <Typography variant="body2" color="text.secondary">No adjustments recorded for this charge.</Typography>
            ) : null}
            <Stack spacing={0.5}>
              {adjustments.map((adj) => (
                <Typography key={adj.id} variant="body2" color="text.secondary">
                  {adj.direction} {formatCents(adj.amountCents)} · {adjustmentReasonLabel(adj.reasonCode)}
                  {adj.creditCarryCents > 0 ? ` · ${formatCents(adj.creditCarryCents)} carried to credit` : ''}
                  {adj.note ? ` · ${adj.note}` : ''}
                </Typography>
              ))}
            </Stack>
          </Box>
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose} variant="outlined">Close</Button>
        <Button
          variant="contained"
          disabled={create.isPending || !amount.trim()}
          onClick={() => create.mutate()}
        >
          {create.isPending ? 'Applying…' : 'Apply adjustment'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
