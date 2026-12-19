// Pure helpers for immutable billing statement views and charge adjustments.
// The backend returns raw ChargeAdjustment documents (Mongo `_id`) from
// list/create while statement items contain view adjustments (`id`). We
// normalize both shapes without changing any financial amount.
import type {
  BillingStatementView,
  ChargeAdjustment,
  RawChargeAdjustment,
} from '@/lib/api/statements';

export function normalizeAdjustment(raw: RawChargeAdjustment | ChargeAdjustment): ChargeAdjustment {
  if ('id' in raw && typeof raw.id === 'string' && raw.id) {
    const a = raw as ChargeAdjustment;
    return {
      id: a.id,
      rentChargeId: a.rentChargeId,
      direction: a.direction,
      amountCents: a.amountCents,
      appliedChargeCents: Number.isSafeInteger(a.appliedChargeCents) ? a.appliedChargeCents : 0,
      creditCarryCents: Number.isSafeInteger(a.creditCarryCents) ? a.creditCarryCents : 0,
      reasonCode: a.reasonCode,
      note: a.note ?? '',
      createdAt: a.createdAt ?? null,
    };
  }
  const r = raw as RawChargeAdjustment;
  return {
    id: r.id ?? r._id ?? '',
    rentChargeId: r.rentChargeId ?? '',
    direction: r.direction,
    amountCents: r.amountCents,
    appliedChargeCents: Number.isSafeInteger(r.appliedChargeCents) ? (r.appliedChargeCents as number) : 0,
    creditCarryCents: Number.isSafeInteger(r.creditCarryCents) ? (r.creditCarryCents as number) : 0,
    reasonCode: r.reasonCode,
    note: r.note ?? '',
    createdAt: r.createdAt ?? null,
  };
}

export function normalizeAdjustments(list: Array<RawChargeAdjustment | ChargeAdjustment> | null | undefined): ChargeAdjustment[] {
  return (list ?? []).map(normalizeAdjustment);
}

export function statementRevisionLabel(view: Pick<BillingStatementView, 'persisted' | 'revision' | 'latestRevision'>): string {
  if (!view.persisted) return 'Derived view — not yet issued';
  if (view.revision > 0 && view.latestRevision > view.revision) {
    return `Revision ${view.revision} of ${view.latestRevision} (superseded by a newer revision)`;
  }
  if (view.latestRevision > 0) return `Revision ${view.revision} of ${view.latestRevision}`;
  return `Revision ${view.revision}`;
}

export function statementSourceLabel(view: Pick<BillingStatementView, 'persisted'>): string {
  return view.persisted
    ? 'Persisted statement snapshot; paid and balance figures are overlaid live from rent charges.'
    : 'Derived from current rent charges and adjustments; no immutable statement revision has been issued for this period yet.';
}

export function adjustmentEffectLabel(direction: 'DEBIT' | 'CREDIT'): string {
  return direction === 'DEBIT'
    ? 'Debit — increases the amount due'
    : 'Credit — reduces the current balance; any excess credit carries forward as tenant credit';
}

export function adjustmentReasonLabel(reason: string): string {
  const map: Record<string, string> = {
    GOODWILL: 'Goodwill',
    BILLING_CORRECTION: 'Billing correction',
    UTILITY_CORRECTION: 'Utility correction',
    LATE_FEE_WAIVER: 'Late fee waiver',
    LEASE_CONCESSION: 'Lease concession',
    OTHER: 'Other',
  };
  return map[reason] ?? reason;
}

/** True only when the charge has an open balance; adjustments never create a cash receipt. */
export function canAdjustCharge(line: { status: string | null }): boolean {
  return line.status !== 'CANCELLED';
}

/** Statement balance is rendered from the backend total; never re-summed client-side. */
export function statementBalanceCents(view: Pick<BillingStatementView, 'totals'>): number {
  return view.totals.balanceCents;
}
