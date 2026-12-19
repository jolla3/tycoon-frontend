import { describe, expect, it } from 'vitest';
import {
  adjustmentEffectLabel,
  normalizeAdjustment,
  normalizeAdjustments,
  statementRevisionLabel,
  statementSourceLabel,
} from './statement-view';

describe('statement adjustment normalization', () => {
  it('normalizes raw Mongo `_id` adjustments from list/create endpoints', () => {
    const adj = normalizeAdjustment({
      _id: 'adj-1',
      rentChargeId: 'charge-1',
      direction: 'CREDIT',
      amountCents: 5000,
      appliedChargeCents: 3000,
      creditCarryCents: 2000,
      reasonCode: 'GOODWILL',
      note: 'service issue',
      createdAt: '2026-12-18T00:00:00.000Z',
    });
    expect(adj.id).toBe('adj-1');
    expect(adj.amountCents).toBe(5000);
    expect(adj.appliedChargeCents).toBe(3000);
    expect(adj.creditCarryCents).toBe(2000);
    expect(adj.note).toBe('service issue');
  });

  it('keeps already-normalized statement adjustment views unchanged', () => {
    const adj = normalizeAdjustment({
      id: 'adj-2',
      rentChargeId: 'charge-2',
      direction: 'DEBIT',
      amountCents: 1000,
      appliedChargeCents: 1000,
      creditCarryCents: 0,
      reasonCode: 'BILLING_CORRECTION',
      note: '',
      createdAt: null,
    });
    expect(adj.id).toBe('adj-2');
    expect(adj.createdAt).toBeNull();
  });

  it('normalizes lists and tolerates missing fields without inventing money', () => {
    const rows = normalizeAdjustments([{ _id: 'a', direction: 'DEBIT', amountCents: 1, reasonCode: 'OTHER' }]);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.appliedChargeCents).toBe(0);
    expect(rows[0]!.creditCarryCents).toBe(0);
    expect(normalizeAdjustments(null)).toEqual([]);
  });
});

describe('statement revision labels', () => {
  it('distinguishes derived views from persisted revisions', () => {
    expect(statementRevisionLabel({ persisted: false, revision: 0, latestRevision: 0 })).toMatch(/Derived/);
    expect(statementRevisionLabel({ persisted: true, revision: 2, latestRevision: 2 })).toBe('Revision 2 of 2');
    expect(statementRevisionLabel({ persisted: true, revision: 1, latestRevision: 2 })).toMatch(/superseded/);
  });

  it('explains live balance overlay for persisted statements', () => {
    expect(statementSourceLabel({ persisted: true })).toMatch(/live/);
    expect(statementSourceLabel({ persisted: false })).toMatch(/no immutable statement revision/);
  });

  it('explains debit and credit effects without implying a cash receipt', () => {
    expect(adjustmentEffectLabel('DEBIT')).toMatch(/increases/);
    expect(adjustmentEffectLabel('CREDIT')).toMatch(/credit carries forward/);
  });
});
