'use client';

import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Card,
  Stack,
  TextField,
  Button,
  Alert,
  Chip,
  Typography,
  Box,
  Tabs,
  Tab,
  Select,
  MenuItem,
  FormControlLabel,
  Checkbox,
  Divider,
  Switch,
  Skeleton,
} from '@mui/material';
import { MessageSquare, Send } from 'lucide-react';
import { PageHeader } from '@/components/layout/page-header';
import { DataTable, type DataTableColumn } from '@/components/data-display/data-table';
import { FreshnessBadge } from '@/components/data-display/freshness-badge';
import { smsApi, type SmsRecipientGroup, type PreviewSmsResult } from '@/lib/api/sms';
import { notificationSettingsApi, type BillingSmsMode, type NotificationSettings } from '@/lib/api/notification-settings';
import { tenantsApi } from '@/lib/api/tenants';
import { housesApi } from '@/lib/api/houses';
import { dateFormat } from '@/lib/dates/period';
import { ApiError } from '@/lib/api/client';
import { useCachedQuery } from '@/hooks/use-cached-query';
import { useSession } from '@/features/auth/session-context';
import { identityKeyFromUser } from '@/lib/session/local-session-marker';
import { useVisibleEstates } from '@/features/estates/use-visible-estates';
import { useConnectivity } from '@/lib/sync/connectivity';
import { permissions } from '@/lib/permissions/permissions';
import { formatCents, UNAVAILABLE } from '@/lib/formatting/currency';
import {
  billingSmsModeLabel,
  deliveryRateLabel,
  metricsStatusRows,
  metricsSummaryRows,
  smsCostLabel,
  smsStatementLabel,
  statementSmsResultNotice,
  templateLabel,
} from '@/features/sms/sms-v2';
import type { SmsMessage } from '@/types/api';

type SmsCampaignType = 'broadcast' | 'billing_notification' | 'arrears_notice' | 'rent_reminder';
type SmsTab = 'history' | 'send' | 'statement' | 'campaign' | 'templates' | 'preferences' | 'metrics' | 'preview';

const STATUS_COLOR: Record<SmsMessage['status'], 'success' | 'error' | 'warning' | 'default'> = {
  sent: 'success',
  failed: 'error',
  unknown: 'warning',
  queued: 'default',
  processing: 'default',
  cancelled: 'default',
};

const GROUP_LABELS: Record<SmsRecipientGroup, string> = {
  ALL_TENANTS: 'All active tenants',
  ESTATE: 'One estate',
  SELECTED_TENANTS: 'Selected tenants',
  ARREARS: 'Rent arrears (outstanding balance)',
  OUTSTANDING: 'Outstanding balance',
};

const CAMPAIGN_LABELS: Record<SmsCampaignType, string> = {
  arrears_notice: 'Rent arrears',
  rent_reminder: 'Rent reminder',
  billing_notification: 'Billing statement notification',
  broadcast: 'General announcement / custom message',
};

const METRIC_TYPES = [
  'billing_notification',
  'rent_reminder',
  'arrears_notice',
  'payment_confirmation',
  'broadcast',
] as const;

export default function SmsPage() {
  const [tab, setTab] = useState<SmsTab>('history');
  const queryClient = useQueryClient();
  const { user } = useSession();
  const identity = user ? identityKeyFromUser(user) : 'anon';
  const canBroadcast = user
    ? permissions.canManageTenants(user.role) || permissions.canManageEstates(user.role)
    : false;

  const { data, isLoading, error, freshness, cachedAt } = useCachedQuery(
    `${identity}:sms:history`,
    ['sms', 'history', identity],
    () => smsApi.history()
  );

  const columns: DataTableColumn<SmsMessage>[] = [
    { key: 'phone', header: 'Recipient', render: (m) => m.phoneNumber || '—' },
    {
      key: 'status',
      header: 'Status',
      render: (m) => (
        <Chip size="small" label={m.status} color={STATUS_COLOR[m.status] ?? 'default'} variant="outlined" />
      ),
    },
    {
      key: 'type',
      header: 'Type',
      render: (m) => templateLabel(m.type),
    },
    {
      key: 'message',
      header: 'Message',
      render: (m) => {
        const linked = smsStatementLabel(m);
        return (
          <Box sx={{ maxWidth: 520, minWidth: 240 }}>
            {linked ? (
              <Typography variant="caption" color="text.secondary" component="div">{linked}</Typography>
            ) : null}
            <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
              {m.message}
            </Typography>
            {m.segmentCount != null ? (
              <Typography variant="caption" color="text.secondary" component="div">{m.segmentCount} segment(s)</Typography>
            ) : null}
            {m.dispatchMode === 'SUPPRESSED' ? (
              <Typography variant="caption" color="warning.main" component="div">Saved for review · sending disabled</Typography>
            ) : null}
            {m.failureReason && (m.status === 'failed' || m.status === 'unknown') ? (
              <Typography variant="caption" color="error.main" component="div">{m.failureReason}</Typography>
            ) : null}
          </Box>
        );
      },
    },
    {
      key: 'date',
      header: 'Queued / sent',
      render: (m) => (m.createdAt || m.sentAt ? dateFormat(m.createdAt || m.sentAt!, 'DD MMM, HH:mm') : '—'),
    },
  ];

  const onQueued = () => {
    queryClient.invalidateQueries({ queryKey: ['sms', 'history'] });
    queryClient.invalidateQueries({ queryKey: ['sms', 'metrics'] });
  };

  return (
    <>
      <PageHeader
        title="SMS"
        description="Statement SMS, templates, billing mode preferences, delivery metrics and message history. Delivery and cost are never assumed."
      />

      {freshness !== 'live' && (
        <Box sx={{ mb: 1.5 }}>
          <FreshnessBadge freshness={freshness} cachedAt={cachedAt} />
        </Box>
      )}

      <Tabs value={tab} onChange={(_, v: SmsTab) => setTab(v)} sx={{ mb: 2, borderBottom: '1px solid', borderColor: 'divider' }} variant="scrollable" aria-label="SMS sections">
        <Tab value="history" label="History" />
        <Tab value="send" label="Send one" />
        <Tab value="statement" label="Statement SMS" />
        {canBroadcast ? <Tab value="campaign" label="Campaign" /> : null}
        <Tab value="templates" label="Templates" />
        <Tab value="preferences" label="Preferences" />
        <Tab value="metrics" label="Delivery metrics" />
        <Tab value="preview" label="Preview" />
      </Tabs>

      {tab === 'history' && (
        <Card>
          <DataTable
            columns={columns}
            rows={data}
            rowKey={(m) => m._id}
            isLoading={isLoading}
            error={error}
            emptyIcon={MessageSquare}
            emptyTitle="No SMS history"
            emptyDescription="Queued and sent messages appear here."
            renderMobileCard={(m) => {
              const linked = smsStatementLabel(m);
              return (
                <Card variant="outlined" sx={{ p: 2 }}>
                  <Stack direction="row" justifyContent="space-between" alignItems="center">
                    <Typography fontWeight={600}>{m.phoneNumber || '—'}</Typography>
                    <Chip size="small" label={m.status} color={STATUS_COLOR[m.status] ?? 'default'} variant="outlined" />
                  </Stack>
                  <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 0.5 }}>
                    {templateLabel(m.type)}
                    {linked ? ` · ${linked}` : ''}
                  </Typography>
                  <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                    {m.message}
                  </Typography>
                  {m.dispatchMode === 'SUPPRESSED' ? (
                    <Typography variant="caption" color="warning.main" component="div">Saved for review · sending disabled</Typography>
                  ) : null}
                  {m.failureReason && (m.status === 'failed' || m.status === 'unknown') ? (
                    <Typography variant="caption" color="error.main" component="div">{m.failureReason}</Typography>
                  ) : null}
                </Card>
              );
            }}
          />
        </Card>
      )}

      {tab === 'send' && <SendOneForm onQueued={onQueued} />}
      {tab === 'statement' && <StatementSmsForm onQueued={onQueued} />}
      {tab === 'campaign' && canBroadcast && <BroadcastForm onQueued={onQueued} />}
      {tab === 'templates' && <TemplatesTab />}
      {tab === 'preferences' && <PreferencesTab canManage={canBroadcast} />}
      {tab === 'metrics' && <MetricsTab />}
      {tab === 'preview' && <PreviewForm />}
    </>
  );
}

function SendOneForm({ onQueued }: { onQueued: () => void }) {
  const connectivity = useConnectivity();
  const canReach = connectivity.state === 'online' || connectivity.state === 'syncing' || connectivity.state === 'sync-error';
  const [tenantId, setTenantId] = useState('');
  const [message, setMessage] = useState('');
  const [forceResend, setForceResend] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);

  const { data: tenants } = useQuery({
    queryKey: ['tenants', 'for-sms-one'],
    queryFn: () => tenantsApi.list(),
  });
  const activeTenants = (tenants ?? []).filter((t) => t.status === 'active');

  const send = useMutation({
    mutationFn: () => smsApi.send({ tenantId, message, forceResend }),
    onSuccess: () => {
      setResult('Message queued. Delivery is not yet confirmed.');
      setFormError(null);
      setMessage('');
      onQueued();
    },
    onError: (err) => setFormError(err instanceof ApiError ? err.message : 'Unable to queue message.'),
  });

  return (
    <Card sx={{ p: 2 }}>
      <Stack spacing={2} maxWidth={640}>
        {!canReach ? <Alert severity="warning">An internet connection is required to queue SMS.</Alert> : null}
        {formError ? <Alert severity="error" role="alert">{formError}</Alert> : null}
        {result ? <Alert severity="success" role="status">{result}</Alert> : null}
        <Select
          displayEmpty
          value={tenantId}
          onChange={(e) => setTenantId(e.target.value)}
          fullWidth
          inputProps={{ 'aria-label': 'Tenant recipient' }}
        >
          <MenuItem value="" disabled>Select tenant</MenuItem>
          {activeTenants.map((t) => (
            <MenuItem key={t._id} value={t._id}>
              {t.name} · {t.phone}
            </MenuItem>
          ))}
        </Select>
        <TextField
          label="Message"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          required
          multiline
          minRows={3}
          fullWidth
          inputProps={{ maxLength: 1000, 'aria-label': 'SMS message text' }}
        />
        <FormControlLabel
          control={<Checkbox checked={forceResend} onChange={(e) => setForceResend(e.target.checked)} />}
          label="Force resend (bypass backend deduplication if supported)"
        />
        <Button
          variant="contained"
          startIcon={<Send size={16} />}
          disabled={!tenantId || !message || send.isPending || !canReach}
          onClick={() => {
            setFormError(null);
            setResult(null);
            send.mutate();
          }}
          sx={{ alignSelf: 'flex-start' }}
        >
          {!canReach ? 'Offline' : send.isPending ? 'Queueing…' : 'Queue message'}
        </Button>
      </Stack>
    </Card>
  );
}

function StatementSmsForm({ onQueued }: { onQueued: () => void }) {
  const connectivity = useConnectivity();
  const canReach = connectivity.state === 'online' || connectivity.state === 'syncing' || connectivity.state === 'sync-error';
  const [by, setBy] = useState<'tenant' | 'house'>('tenant');
  const [tenantId, setTenantId] = useState('');
  const [houseId, setHouseId] = useState('');
  const [period, setPeriod] = useState('');
  const [forceResend, setForceResend] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { data: tenants } = useQuery({
    queryKey: ['tenants', 'for-sms-statement'],
    queryFn: () => tenantsApi.list(),
  });
  const { data: houses } = useQuery({
    queryKey: ['houses', 'for-sms-statement'],
    queryFn: () => housesApi.list({ limit: 200 }),
  });
  const activeTenants = (tenants ?? []).filter((t) => t.status === 'active');

  const send = useMutation({
    mutationFn: () => {
      if (period.trim() && !/^\d{4}-(0[1-9]|1[0-2])$/.test(period.trim())) {
        throw new Error('Period must use YYYY-MM');
      }
      return smsApi.sendStatement({
        tenantId: by === 'tenant' ? tenantId : undefined,
        houseId: by === 'house' ? houseId : undefined,
        period: period.trim() || undefined,
        forceResend,
      });
    },
    onSuccess: (result) => {
      setNotice(statementSmsResultNotice(result));
      setError(null);
      onQueued();
    },
    onError: (err) => {
      setNotice(null);
      setError(err instanceof ApiError ? err.message : err instanceof Error ? err.message : 'Unable to queue statement SMS.');
    },
  });

  const recipientId = by === 'tenant' ? tenantId : houseId;

  return (
    <Card sx={{ p: 2 }}>
      <Stack spacing={2} maxWidth={640}>
        <Alert severity="info">
          Queues the stored statement-based billing notification template with the tenant&apos;s statement revision. Delivery is not confirmed until the provider reports status. Recipients with no phone or an opt-out may be suppressed for review.
        </Alert>
        {!canReach ? <Alert severity="warning">An internet connection is required to queue SMS.</Alert> : null}
        {error ? <Alert severity="error" role="alert">{error}</Alert> : null}
        {notice ? <Alert severity="success" role="status">{notice}</Alert> : null}
        <Box>
          <Typography variant="caption" color="text.secondary" component="label" htmlFor="statement-sms-by">
            Recipient type
          </Typography>
          <Select
            id="statement-sms-by"
            value={by}
            onChange={(e) => setBy(e.target.value as 'tenant' | 'house')}
            fullWidth
            inputProps={{ 'aria-label': 'Statement recipient type' }}
          >
            <MenuItem value="tenant">By tenant</MenuItem>
            <MenuItem value="house">By house (occupant resolved by backend)</MenuItem>
          </Select>
        </Box>
        {by === 'tenant' ? (
          <Select
            displayEmpty
            value={tenantId}
            onChange={(e) => setTenantId(e.target.value)}
            fullWidth
            inputProps={{ 'aria-label': 'Tenant recipient' }}
          >
            <MenuItem value="" disabled>Select tenant</MenuItem>
            {activeTenants.map((t) => (
              <MenuItem key={t._id} value={t._id}>{t.name} · {t.phone}</MenuItem>
            ))}
          </Select>
        ) : (
          <Select
            displayEmpty
            value={houseId}
            onChange={(e) => setHouseId(e.target.value)}
            fullWidth
            inputProps={{ 'aria-label': 'House recipient' }}
          >
            <MenuItem value="" disabled>Select house</MenuItem>
            {(houses?.items ?? []).map((h) => (
              <MenuItem key={h._id} value={h._id}>{h.houseNumber}</MenuItem>
            ))}
          </Select>
        )}
        <TextField
          label="Period (optional, YYYY-MM)"
          value={period}
          onChange={(e) => setPeriod(e.target.value)}
          fullWidth
          placeholder="Latest statement"
          inputProps={{ 'aria-label': 'Statement period YYYY-MM' }}
        />
        <FormControlLabel
          control={<Checkbox checked={forceResend} onChange={(e) => setForceResend(e.target.checked)} />}
          label="Force resend for this statement revision"
        />
        <Button
          variant="contained"
          startIcon={<Send size={16} />}
          disabled={!recipientId || send.isPending || !canReach}
          onClick={() => { setError(null); setNotice(null); send.mutate(); }}
          sx={{ alignSelf: 'flex-start' }}
        >
          {!canReach ? 'Offline' : send.isPending ? 'Queueing…' : 'Queue statement SMS'}
        </Button>
      </Stack>
    </Card>
  );
}

function BroadcastForm({ onQueued }: { onQueued: () => void }) {
  const connectivity = useConnectivity();
  const canReach = connectivity.state === 'online' || connectivity.state === 'syncing' || connectivity.state === 'sync-error';
  const { estates } = useVisibleEstates();
  const [group, setGroup] = useState<SmsRecipientGroup>('ALL_TENANTS');
  const [estateId, setEstateId] = useState('');
  const [tenantIdsRaw, setTenantIdsRaw] = useState('');
  const [message, setMessage] = useState('');
  const [forceResend, setForceResend] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [msgType, setMsgType] = useState<SmsCampaignType>('broadcast');
  const [previewText, setPreviewText] = useState<string | null>(null);
  const [sampleTenantId, setSampleTenantId] = useState('');
  const [period, setPeriod] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });

  const { data: tenants } = useQuery({
    queryKey: ['tenants', 'for-sms-campaign'],
    queryFn: () => tenantsApi.list(),
  });
  const activeTenants = (tenants ?? []).filter((t) => t.status === 'active');

  const isTemplateCampaign =
    msgType === 'billing_notification' || msgType === 'arrears_notice' || msgType === 'rent_reminder';

  const tenantIds = useMemo(
    () =>
      tenantIdsRaw
        .split(/[\s,]+/)
        .map((s) => s.trim())
        .filter(Boolean),
    [tenantIdsRaw]
  );

  const broadcast = useMutation({
    mutationFn: () =>
      smsApi.broadcast({
        recipientGroup: group,
        estateId:
          group === 'ESTATE' || group === 'ARREARS' || group === 'OUTSTANDING'
            ? estateId || undefined
            : undefined,
        tenantIds: group === 'SELECTED_TENANTS' ? tenantIds : undefined,
        message: isTemplateCampaign ? message || undefined : message,
        type: msgType,
        period: msgType === 'billing_notification' && period ? period : undefined,
        forceResend,
      }),
    onSuccess: (data) => {
      const resolved = data.recipientsResolved ?? data.messagesQueued ?? '—';
      setResult(
        `Campaign queued (ref ${String(data.broadcastId || '').slice(-10) || '—'}). Recipients resolved / messages queued: ${resolved}. Status remains queued until delivery is confirmed.`
      );
      setMessage('');
      setPreviewText(null);
      onQueued();
    },
    onError: (err) => setFormError(err instanceof ApiError ? err.message : 'Unable to queue campaign.'),
  });

  const previewRun = useMutation({
    mutationFn: () =>
      smsApi.preview({
        template: msgType === 'broadcast' ? 'billing_notification' : msgType,
        tenantId: msgType === 'billing_notification' ? sampleTenantId || undefined : sampleTenantId || undefined,
        period: msgType === 'billing_notification' && period ? period : undefined,
      }),
    onSuccess: (data) => {
      setPreviewText(
        `Campaign: ${CAMPAIGN_LABELS[msgType]}\nRecipient group: ${GROUP_LABELS[group]}\n---\n${data.message || JSON.stringify(data)}\n---\nPreview does not send SMS.`
      );
    },
    onError: (err) => setFormError(err instanceof ApiError ? err.message : 'Unable to generate preview.'),
  });

  const canQueue =
    (isTemplateCampaign || Boolean(message.trim())) &&
    !broadcast.isPending &&
    canReach &&
    !(group === 'ESTATE' && !estateId) &&
    !(group === 'SELECTED_TENANTS' && tenantIds.length === 0) &&
    !(msgType === 'billing_notification' && !/^\d{4}-(0[1-9]|1[0-2])$/.test(period));

  const canPreview =
    !previewRun.isPending &&
    canReach &&
    (msgType === 'broadcast' || msgType !== 'billing_notification' || Boolean(sampleTenantId));

  return (
    <Card sx={{ p: 2 }}>
      <Stack spacing={2} maxWidth={640}>
        {!canReach ? (
          <Alert severity="warning">An internet connection is required for SMS campaigns.</Alert>
        ) : null}
        <Alert severity="info">
          Template campaigns use stored server templates and do not require a manual message. General announcements require message text. Preview never sends.
        </Alert>
        {formError ? <Alert severity="error" role="alert">{formError}</Alert> : null}
        {result ? <Alert severity="success" role="status">{result}</Alert> : null}

        <Box>
          <Typography variant="caption" color="text.secondary" component="label" htmlFor="campaign-type">
            Campaign type
          </Typography>
          <Select
            id="campaign-type"
            value={msgType}
            onChange={(e) => { setMsgType(e.target.value as SmsCampaignType); setPreviewText(null); }}
            fullWidth
            inputProps={{ 'aria-label': 'Campaign type' }}
          >
            {(Object.keys(CAMPAIGN_LABELS) as SmsCampaignType[]).map((key) => (
              <MenuItem key={key} value={key}>{CAMPAIGN_LABELS[key]}</MenuItem>
            ))}
          </Select>
        </Box>

        <Box>
          <Typography variant="caption" color="text.secondary" component="label" htmlFor="campaign-recipients">
            Recipients
          </Typography>
          <Select
            id="campaign-recipients"
            value={group}
            onChange={(e) => setGroup(e.target.value as SmsRecipientGroup)}
            fullWidth
            inputProps={{ 'aria-label': 'Campaign recipient group' }}
          >
            {(Object.keys(GROUP_LABELS) as SmsRecipientGroup[]).map((g) => (
              <MenuItem key={g} value={g}>{GROUP_LABELS[g]}</MenuItem>
            ))}
          </Select>
        </Box>

        {(group === 'ESTATE' || group === 'ARREARS' || group === 'OUTSTANDING') && (
          <Select
            displayEmpty
            value={estateId}
            onChange={(e) => setEstateId(e.target.value)}
            fullWidth
            inputProps={{ 'aria-label': 'Campaign estate filter' }}
          >
            <MenuItem value="">
              {group === 'ESTATE' ? 'Select estate (required)' : 'All estates (optional filter)'}
            </MenuItem>
            {estates?.map((e) => (
              <MenuItem key={e._id} value={e._id}>{e.name}</MenuItem>
            ))}
          </Select>
        )}

        {group === 'SELECTED_TENANTS' && (
          <TenantMultiSelect selectedIds={tenantIds} onChange={(ids) => setTenantIdsRaw(ids.join(','))} />
        )}

        {msgType === 'billing_notification' ? (
          <TextField
            label="Billing period (YYYY-MM)"
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
            fullWidth
            error={!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)}
            helperText="Statements are resolved per tenant for this billing period."
            inputProps={{ 'aria-label': 'Billing notification period' }}
          />
        ) : null}

        <TextField
          label={isTemplateCampaign ? 'Message (optional — server renders template)' : 'Message'}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          required={!isTemplateCampaign}
          multiline
          minRows={4}
          fullWidth
          inputProps={{ maxLength: 1000, 'aria-label': 'Campaign message text' }}
          helperText={
            isTemplateCampaign
              ? 'Leave blank for automated campaigns; the backend renders the template per tenant.'
              : 'Required for general / custom announcements.'
          }
        />

        <FormControlLabel
          control={<Checkbox checked={forceResend} onChange={(e) => setForceResend(e.target.checked)} />}
          label="Force resend (explicit backend override of notification deduplication)"
        />

        {msgType !== 'broadcast' ? (
          <Box>
            <Typography variant="caption" color="text.secondary" component="label" htmlFor="campaign-sample-tenant">
              Preview sample tenant {msgType === 'billing_notification' ? '(required for billing preview)' : '(optional)'}
            </Typography>
            <Select
              id="campaign-sample-tenant"
              displayEmpty
              value={sampleTenantId}
              onChange={(e) => setSampleTenantId(e.target.value)}
              fullWidth
              inputProps={{ 'aria-label': 'Preview sample tenant' }}
            >
              <MenuItem value="">{msgType === 'billing_notification' ? 'Select sample tenant' : 'No sample tenant'}</MenuItem>
              {activeTenants.map((t) => (
                <MenuItem key={t._id} value={t._id}>{t.name} · {t.phone}</MenuItem>
              ))}
            </Select>
            {msgType === 'billing_notification' ? (
              <Typography variant="caption" color="text.secondary" component="div">
                Billing previews are calculated from saved charges and statements for the selected tenant; never from typed amounts.
              </Typography>
            ) : null}
          </Box>
        ) : null}

        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
          <Button
            variant="outlined"
            disabled={!canPreview}
            onClick={() => {
              setFormError(null);
              setPreviewText(null);
              if (msgType === 'broadcast') {
                setPreviewText(
                  `Campaign: ${CAMPAIGN_LABELS[msgType]}\nRecipient group: ${GROUP_LABELS[group]}\n---\n${message || '(no message text yet)'}\n---\nPreview does not send SMS.`
                );
                return;
              }
              previewRun.mutate();
            }}
          >
            {previewRun.isPending ? 'Previewing…' : 'Preview (does not send)'}
          </Button>
          <Button
            variant="contained"
            startIcon={<Send size={16} />}
            disabled={!canQueue}
            onClick={() => {
              setFormError(null);
              setResult(null);
              broadcast.mutate();
            }}
          >
            {!canReach ? 'Offline' : broadcast.isPending ? 'Queueing…' : 'Confirm & Queue'}
          </Button>
        </Stack>

        {previewText ? (
          <Box
            sx={{
              p: 2,
              bgcolor: 'grey.50',
              borderRadius: 1,
              whiteSpace: 'pre-wrap',
              fontFamily: '"IBM Plex Mono", monospace',
              fontSize: 13,
            }}
          >
            {previewText}
          </Box>
        ) : null}
      </Stack>
    </Card>
  );
}

function TemplatesTab() {
  const query = useQuery({
    queryKey: ['notification-settings', 'all'],
    queryFn: () => notificationSettingsApi.get(),
  });

  if (query.isLoading) {
    return <Card sx={{ p: 2 }} aria-busy="true"><Skeleton height={120} /></Card>;
  }
  if (query.isError) {
    return (
      <Alert severity="error" role="alert">
        {query.error instanceof ApiError ? query.error.message : 'Unable to load template catalog.'}
      </Alert>
    );
  }
  const data = query.data;

  return (
    <Stack spacing={2}>
      <Card sx={{ p: 2 }}>
        <Typography variant="subtitle1" component="h3" gutterBottom>Stored notification templates</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
          Versioned server-side templates. The backend selects the active version; messages record the template version used.
        </Typography>
        <Stack spacing={1} divider={<Divider />}>
          {(data?.templates ?? []).map((t) => (
            <Stack key={`${t.type}:${t.version}`} direction={{ xs: 'column', sm: 'row' }} spacing={1} justifyContent="space-between" alignItems={{ sm: 'center' }}>
              <Box>
                <Typography fontWeight={600}>{templateLabel(t.type)}</Typography>
                <Typography variant="caption" color="text.secondary">
                  {t.type} · version {t.version || UNAVAILABLE}
                </Typography>
              </Box>
              <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                {t.statementBased ? <Chip size="small" label="Statement-based" color="info" variant="outlined" /> : null}
                {t.automatic ? <Chip size="small" label="Automatic eligible" color="success" variant="outlined" /> : null}
                {!t.statementBased && !t.automatic ? <Chip size="small" label="Manual only" variant="outlined" /> : null}
              </Stack>
            </Stack>
          ))}
          {(data?.templates ?? []).length === 0 ? (
            <Typography variant="body2" color="text.secondary">No templates reported by the backend.</Typography>
          ) : null}
        </Stack>
      </Card>
      <Card sx={{ p: 2 }}>
        <Typography variant="subtitle1" component="h3" gutterBottom>Automatic mode policy</Typography>
        <Typography variant="body2" color="text.secondary">
          {data?.automaticModePolicy || UNAVAILABLE}
        </Typography>
        <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 1 }}>
          Delivery metrics source: {data?.deliveryMetricsEndpoint || UNAVAILABLE}
        </Typography>
      </Card>
    </Stack>
  );
}

function PreferencesTab({ canManage }: { canManage: boolean }) {
  const qc = useQueryClient();
  const [tenantId, setTenantId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const settingsQuery = useQuery({
    queryKey: ['notification-settings', 'all'],
    queryFn: () => notificationSettingsApi.get(),
  });
  const tenantsQuery = useQuery({
    queryKey: ['tenants', 'for-sms-preferences'],
    queryFn: () => tenantsApi.list(),
  });

  const updateEstate = useMutation({
    mutationFn: (input: { estateId: string; billingSmsMode: BillingSmsMode }) => notificationSettingsApi.updateEstate(input),
    onSuccess: (result) => {
      setError(null);
      setNotice(`${result.name}: billing SMS mode set to ${result.billingSmsMode}.`);
      qc.invalidateQueries({ queryKey: ['notification-settings'] });
      qc.invalidateQueries({ queryKey: ['estate-workspace'] });
    },
    onError: (err) => { setNotice(null); setError(err instanceof ApiError ? err.message : 'Unable to update estate billing SMS mode.'); },
  });

  const tenantPreference = useMutation({
    mutationFn: (input: { tenantId: string; smsOptOut: boolean }) =>
      notificationSettingsApi.updateTenantPreference(input.tenantId, { smsOptOut: input.smsOptOut }),
    onSuccess: (result) => {
      setError(null);
      setNotice(`${result.name}: SMS ${result.smsOptOut ? 'opted out' : 'enabled'}${result.hasPhone ? '' : ' (no phone on file)'}.`);
      qc.invalidateQueries({ queryKey: ['notification-settings'] });
      qc.invalidateQueries({ queryKey: ['tenants'] });
      qc.invalidateQueries({ queryKey: ['tenant', result.tenantId] });
    },
    onError: (err) => { setNotice(null); setError(err instanceof ApiError ? err.message : 'Unable to update tenant SMS preference.'); },
  });

  const selectedTenant = (tenantsQuery.data ?? []).find((t) => t._id === tenantId);

  return (
    <Stack spacing={2}>
      {error ? <Alert severity="error" role="alert">{error}</Alert> : null}
      {notice ? <Alert severity="success" role="status">{notice}</Alert> : null}
      {!canManage ? (
        <Alert severity="info">Only owners and administrators can change billing SMS mode and tenant opt-out preferences.</Alert>
      ) : null}
      <Card sx={{ p: 2 }}>
        <Typography variant="subtitle1" component="h3" gutterBottom>Estate billing SMS workflow</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
          MANUAL: operators send statement SMS explicitly. AUTO: scheduled billing statements queue automatically per the backend policy.
        </Typography>
        {settingsQuery.isLoading ? <Skeleton height={80} /> : null}
        {settingsQuery.isError ? (
          <Alert severity="error" role="alert">
            {settingsQuery.error instanceof ApiError ? settingsQuery.error.message : 'Unable to load notification settings.'}
          </Alert>
        ) : null}
        <Stack spacing={1.5} divider={<Divider />}>
          {(settingsQuery.data?.estates ?? []).map((estate) => (
            <Stack key={estate.estateId} direction={{ xs: 'column', sm: 'row' }} spacing={1.5} justifyContent="space-between" alignItems={{ sm: 'center' }}>
              <Box>
                <Typography fontWeight={600}>{estate.name}</Typography>
                <Typography variant="caption" color="text.secondary">
                  {billingSmsModeLabel(estate.billingSmsMode)}
                  {estate.billingSmsTemplateVersion ? ` · template ${estate.billingSmsTemplateVersion}` : ''}
                  {estate.isActive ? '' : ' · estate inactive'}
                </Typography>
              </Box>
              <Select
                size="small"
                value={estate.billingSmsMode}
                disabled={!canManage || updateEstate.isPending}
                onChange={(e) => updateEstate.mutate({ estateId: estate.estateId, billingSmsMode: e.target.value as BillingSmsMode })}
                inputProps={{ 'aria-label': `${estate.name} billing SMS mode` }}
                sx={{ minWidth: 160 }}
              >
                <MenuItem value="MANUAL">MANUAL</MenuItem>
                <MenuItem value="AUTO">AUTO</MenuItem>
              </Select>
            </Stack>
          ))}
          {!settingsQuery.isLoading && (settingsQuery.data?.estates ?? []).length === 0 ? (
            <Typography variant="body2" color="text.secondary">No estates available for notification settings.</Typography>
          ) : null}
        </Stack>
      </Card>
      <Card sx={{ p: 2 }}>
        <Typography variant="subtitle1" component="h3" gutterBottom>Tenant SMS opt-out</Typography>
        <Stack spacing={2} maxWidth={560}>
          <Select
            displayEmpty
            value={tenantId}
            onChange={(e) => setTenantId(e.target.value)}
            fullWidth
            inputProps={{ 'aria-label': 'Tenant for SMS preference' }}
          >
            <MenuItem value="" disabled>Select tenant</MenuItem>
            {(tenantsQuery.data ?? []).map((t) => (
              <MenuItem key={t._id} value={t._id}>{t.name} · {t.phone} · {t.status}</MenuItem>
            ))}
          </Select>
          {selectedTenant ? (
            <Stack direction="row" spacing={2} alignItems="center" justifyContent="space-between">
              <Box>
                <Typography variant="body2">
                  Current preference: {selectedTenant.smsOptOut ? 'Opted out' : 'SMS enabled'}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  Opt-out suppresses billing SMS for this tenant. Updates are recorded by the backend.
                </Typography>
              </Box>
              <Switch
                checked={Boolean(selectedTenant.smsOptOut)}
                disabled={!canManage || tenantPreference.isPending}
                onChange={(e) => tenantPreference.mutate({ tenantId: selectedTenant._id, smsOptOut: e.target.checked })}
                inputProps={{ 'aria-label': 'Tenant SMS opt-out', role: 'switch' }}
              />
            </Stack>
          ) : (
            <Typography variant="body2" color="text.secondary">Select a tenant to view or change their opt-out preference.</Typography>
          )}
        </Stack>
      </Card>
    </Stack>
  );
}

function MetricsTab() {
  const [period, setPeriod] = useState('');
  const [type, setType] = useState('');
  const validPeriod = !period.trim() || /^\d{4}-(0[1-9]|1[0-2])$/.test(period.trim());

  const query = useQuery({
    queryKey: ['sms', 'metrics', period, type],
    queryFn: () => smsApi.metrics({ period: period.trim() || undefined, type: type || undefined }),
    enabled: validPeriod,
  });

  const metrics = query.data;
  const summaryRows = metricsSummaryRows(metrics);
  const statusRows = metricsStatusRows(metrics);

  return (
    <Stack spacing={2}>
      <Card sx={{ p: 2 }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
          <TextField
            label="Period (optional, YYYY-MM)"
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
            size="small"
            error={!validPeriod}
            helperText={!validPeriod ? 'Use YYYY-MM' : 'Leave blank for all time'}
            inputProps={{ 'aria-label': 'Delivery metrics period' }}
          />
          <Select
            size="small"
            value={type}
            onChange={(e) => setType(e.target.value)}
            displayEmpty
            inputProps={{ 'aria-label': 'Delivery metrics message type' }}
            sx={{ minWidth: 200 }}
          >
            <MenuItem value="">All types</MenuItem>
            {METRIC_TYPES.map((t) => (
              <MenuItem key={t} value={t}>{templateLabel(t)}</MenuItem>
            ))}
          </Select>
        </Stack>
      </Card>
      {!validPeriod ? <Alert severity="warning">Enter a valid period to load metrics.</Alert> : null}
      {query.isLoading ? <Card sx={{ p: 2 }} aria-busy="true"><Skeleton height={120} /></Card> : null}
      {query.isError ? (
        <Alert severity="error" role="alert">
          {query.error instanceof ApiError ? query.error.message : 'Unable to load delivery metrics.'}
        </Alert>
      ) : null}
      {metrics ? (
        <>
          <Card sx={{ p: 2 }}>
            <Typography variant="subtitle1" component="h3" gutterBottom>
              Delivery summary {metrics.period ? `· ${metrics.period}` : ''} {metrics.type ? `· ${templateLabel(metrics.type)}` : ''}
            </Typography>
            <Typography variant="caption" color="text.secondary" component="div" sx={{ mb: 1.5 }}>
              Counts come from stored SMS records for the selected scope; upload cost is not provided by the backend.
            </Typography>
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, minmax(0, 1fr))' }, gap: 1.5 }}>
              {summaryRows.map((row) => (
                <Box key={row.label}>
                  <Typography variant="caption" color="text.secondary">{row.label}</Typography>
                  <Typography variant="body1" fontWeight={600} sx={{ fontVariantNumeric: 'tabular-nums' }}>{row.value}</Typography>
                </Box>
              ))}
              <Box>
                <Typography variant="caption" color="text.secondary">Estimated cost</Typography>
                <Typography variant="body1" fontWeight={600}>{smsCostLabel()}</Typography>
                <Typography variant="caption" color="text.secondary">Backend does not report SMS cost.</Typography>
              </Box>
            </Box>
          </Card>
          <Card sx={{ p: 2 }}>
            <Typography variant="subtitle1" component="h3" gutterBottom>Messages by status</Typography>
            <Stack direction="row" spacing={2} flexWrap="wrap" useFlexGap>
              {statusRows.map((row) => (
                <Box key={row.label} sx={{ minWidth: 100 }}>
                  <Typography variant="caption" color="text.secondary">{row.label}</Typography>
                  <Typography variant="body1" fontWeight={600} sx={{ fontVariantNumeric: 'tabular-nums' }}>{row.value}</Typography>
                </Box>
              ))}
            </Stack>
          </Card>
          <Card sx={{ p: 2 }}>
            <Typography variant="subtitle1" component="h3" gutterBottom>By message type and template version</Typography>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={3}>
              <Box sx={{ flex: 1 }}>
                <Typography variant="subtitle2" component="h4" gutterBottom>Message type</Typography>
                {Object.entries(metrics.byType ?? {}).length === 0 ? (
                  <Typography variant="body2" color="text.secondary">No messages recorded for this scope.</Typography>
                ) : (
                  Object.entries(metrics.byType).map(([key, count]) => (
                    <Typography key={key} variant="body2">{templateLabel(key)}: {count}</Typography>
                  ))
                )}
              </Box>
              <Box sx={{ flex: 1 }}>
                <Typography variant="subtitle2" component="h4" gutterBottom>Template version</Typography>
                {Object.entries(metrics.byTemplateVersion ?? {}).length === 0 ? (
                  <Typography variant="body2" color="text.secondary">No versioned messages recorded.</Typography>
                ) : (
                  Object.entries(metrics.byTemplateVersion).map(([key, count]) => (
                    <Typography key={key} variant="body2">{key || UNAVAILABLE}: {count}</Typography>
                  ))
                )}
              </Box>
            </Stack>
            <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 1.5 }}>
              Delivery rate: {deliveryRateLabel(metrics.deliveryRatePercent)} · Segments: {metrics.segments}
            </Typography>
          </Card>
        </>
      ) : null}
    </Stack>
  );
}

function PreviewForm() {
  const connectivity = useConnectivity();
  const canReach = connectivity.state === 'online' || connectivity.state === 'syncing' || connectivity.state === 'sync-error';
  const [period, setPeriod] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });
  const [tenantId, setTenantId] = useState('');
  const [houseId, setHouseId] = useState('');
  const [tenantName, setTenantName] = useState('');
  const [houseNumber, setHouseNumber] = useState('');
  const [template, setTemplate] = useState<'billing_notification' | 'rent_reminder' | 'arrears_notice' | 'payment_confirmation'>(
    'billing_notification'
  );
  const [result, setResult] = useState<PreviewSmsResult | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const { data: tenants } = useQuery({
    queryKey: ['tenants', 'for-sms-preview'],
    queryFn: () => tenantsApi.list(),
  });
  const { data: houses } = useQuery({
    queryKey: ['houses', 'for-sms-preview'],
    queryFn: () => housesApi.list({ limit: 200 }),
  });

  const needsRecipient = template === 'billing_notification';
  const recipientMissing = needsRecipient && !tenantId && !houseId;

  const run = useMutation({
    mutationFn: () =>
      smsApi.preview({
        template,
        period: period.trim() || undefined,
        tenantId: tenantId || undefined,
        houseId: houseId || undefined,
        tenantName: tenantName || undefined,
        houseNumber: houseNumber || undefined,
      }),
    onSuccess: (data) => { setResult(data); setFormError(null); },
    onError: (err) => { setResult(null); setFormError(err instanceof ApiError ? err.message : 'Unable to generate preview.'); },
  });

  return (
    <Stack spacing={2}>
      <Card sx={{ p: 2 }}>
        <Stack spacing={2} maxWidth={640}>
          <Typography variant="body2" color="text.secondary">
            Preview uses backend templates and saved RentCharge/statement data only. It never sends a message and never calculates balances client-side.
          </Typography>
          {!canReach ? <Alert severity="warning">Preview requires connectivity to the server.</Alert> : null}
          {formError ? <Alert severity="error" role="alert">{formError}</Alert> : null}
          <Box>
            <Typography variant="caption" color="text.secondary" component="label" htmlFor="preview-template">
              Template
            </Typography>
            <Select
              id="preview-template"
              value={template}
              onChange={(e) => setTemplate(e.target.value as typeof template)}
              fullWidth
              inputProps={{ 'aria-label': 'Preview template' }}
            >
              <MenuItem value="billing_notification">Billing statement notification</MenuItem>
              <MenuItem value="rent_reminder">Rent reminder</MenuItem>
              <MenuItem value="arrears_notice">Arrears notice</MenuItem>
              <MenuItem value="payment_confirmation">Payment confirmation</MenuItem>
            </Select>
          </Box>
          <TextField
            label="Period (YYYY-MM)"
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
            fullWidth
            error={Boolean(period.trim()) && !/^\d{4}-(0[1-9]|1[0-2])$/.test(period.trim())}
            inputProps={{ 'aria-label': 'Preview period' }}
          />
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <Select
              displayEmpty
              value={tenantId}
              onChange={(e) => setTenantId(e.target.value)}
              fullWidth
              inputProps={{ 'aria-label': 'Preview tenant' }}
            >
              <MenuItem value="">No tenant selected</MenuItem>
              {(tenants ?? []).map((t) => (
                <MenuItem key={t._id} value={t._id}>{t.name} · {t.phone}</MenuItem>
              ))}
            </Select>
            <Select
              displayEmpty
              value={houseId}
              onChange={(e) => setHouseId(e.target.value)}
              fullWidth
              inputProps={{ 'aria-label': 'Preview house' }}
            >
              <MenuItem value="">No house selected</MenuItem>
              {(houses?.items ?? []).map((h) => (
                <MenuItem key={h._id} value={h._id}>{h.houseNumber}</MenuItem>
              ))}
            </Select>
          </Stack>
          {needsRecipient ? (
            <Alert severity="info">
              Billing notification preview requires a tenant or house so the backend builds the message from saved charges and statement data.
            </Alert>
          ) : null}
          {template !== 'billing_notification' ? (
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
              <TextField
                label="Tenant name (optional override)"
                value={tenantName}
                onChange={(e) => setTenantName(e.target.value)}
                fullWidth
                inputProps={{ 'aria-label': 'Preview tenant name override' }}
              />
              <TextField
                label="House number (optional override)"
                value={houseNumber}
                onChange={(e) => setHouseNumber(e.target.value)}
                fullWidth
                inputProps={{ 'aria-label': 'Preview house number override' }}
              />
            </Stack>
          ) : null}
          <Button
            variant="outlined"
            disabled={run.isPending || !canReach || recipientMissing}
            onClick={() => {
              setFormError(null);
              setResult(null);
              run.mutate();
            }}
            sx={{ alignSelf: 'flex-start' }}
          >
            {run.isPending ? 'Generating…' : 'Generate preview'}
          </Button>
        </Stack>
      </Card>
      {result ? (
        <Card sx={{ p: 2 }}>
          <Typography variant="subtitle1" component="h3" gutterBottom>Generated message</Typography>
          <Box
            sx={{
              p: 2,
              bgcolor: 'grey.50',
              borderRadius: 1,
              whiteSpace: 'pre-wrap',
              fontFamily: '"IBM Plex Mono", monospace',
              fontSize: 13,
              mb: 2,
            }}
          >
            {result.message}
          </Box>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} flexWrap="wrap" useFlexGap>
            <PreviewMeta label="Template" value={result.template || UNAVAILABLE} />
            <PreviewMeta label="Notification version" value={result.notificationVersion || UNAVAILABLE} />
            <PreviewMeta label="Template version" value={result.templateVersion || UNAVAILABLE} />
            <PreviewMeta label="Statement" value={result.statementId || 'Derived / none'} />
            <PreviewMeta label="Statement revision" value={result.statementRevision != null ? String(result.statementRevision) : '0 (derived)'} />
            <PreviewMeta label="Period" value={result.period || UNAVAILABLE} />
            <PreviewMeta label="Recipient" value={result.recipient || UNAVAILABLE} />
            <PreviewMeta label="Segments" value={result.segments != null ? String(result.segments) : UNAVAILABLE} />
            <PreviewMeta label="Cost" value={smsCostLabel()} />
          </Stack>
          <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 1.5 }}>
            Preview does not send SMS. Recipient is shown exactly as returned by the backend (masked where the backend masks it).
          </Typography>
        </Card>
      ) : null}
    </Stack>
  );
}

function PreviewMeta({ label, value }: { label: string; value: string }) {
  return (
    <Box sx={{ minWidth: 120 }}>
      <Typography variant="caption" color="text.secondary">{label}</Typography>
      <Typography variant="body2" sx={{ overflowWrap: 'anywhere', fontVariantNumeric: 'tabular-nums' }}>{value}</Typography>
    </Box>
  );
}

function TenantMultiSelect({
  selectedIds,
  onChange,
}: {
  selectedIds: string[];
  onChange: (ids: string[]) => void;
}) {
  const { data: tenants, isLoading } = useQuery({
    queryKey: ['tenants', 'for-sms-select'],
    queryFn: () => tenantsApi.list(),
  });
  const { data: houses } = useQuery({
    queryKey: ['houses', 'for-sms-select'],
    queryFn: () => housesApi.list({ limit: 200 }),
  });
  const houseMap = new Map((houses?.items ?? []).map((h) => [h._id, h.houseNumber]));
  const active = (tenants ?? []).filter((t) => t.status === 'active');

  const toggle = (id: string) => {
    if (selectedIds.includes(id)) onChange(selectedIds.filter((x) => x !== id));
    else onChange([...selectedIds, id]);
  };

  if (isLoading) return <Typography variant="body2">Loading tenants…</Typography>;
  if (!active.length) {
    return (
      <Typography variant="body2" color="text.secondary">
        No active tenants available.
      </Typography>
    );
  }

  return (
    <Box
      sx={{
        maxHeight: 240,
        overflow: 'auto',
        border: '1px solid',
        borderColor: 'divider',
        borderRadius: 1,
        p: 1,
      }}
    >
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1 }}>
        Select tenants by name / house. Internal IDs are sent to the API only.
      </Typography>
      <Stack spacing={0.5}>
        {active.map((t) => (
          <FormControlLabel
            key={t._id}
            control={
              <Checkbox size="small" checked={selectedIds.includes(t._id)} onChange={() => toggle(t._id)} />
            }
            label={`${t.name} · ${houseMap.get(t.houseId) ?? 'House'} · ${t.phone}`}
          />
        ))}
      </Stack>
      <Typography variant="caption" color="text.secondary">
        {selectedIds.length} selected
      </Typography>
    </Box>
  );
}
