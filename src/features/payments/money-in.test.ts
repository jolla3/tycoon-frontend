import { describe, expect, it } from 'vitest';
import {
  buildMoneyInQuery,
  hasActiveMoneyInFilters,
  resolveMoneyInSource,
  visibleMoneyInSources,
} from './money-in';

const cleanFilters = {
  source: 'ALL' as const,
  search: '',
  sort: 'NEWEST' as const,
  allocation: 'ALL' as const,
  reconciliation: 'ALL' as const,
  tenderMethod: '' as const,
};

describe('Money In source capability gating', () => {
  it('always offers manual sources and gates bank/M-PESA tabs', () => {
    expect(visibleMoneyInSources(false, false)).toEqual(['ALL', 'MANUAL']);
    expect(visibleMoneyInSources(true, true)).toEqual(['ALL', 'MANUAL', 'MPESA', 'BANK']);
    expect(visibleMoneyInSources(true, false)).toEqual(['ALL', 'MANUAL', 'BANK']);
  });

  it('falls back to ALL when the selected source is no longer entitled', () => {
    expect(resolveMoneyInSource('MPESA', true, false)).toBe('ALL');
    expect(resolveMoneyInSource('MPESA', false, true)).toBe('MPESA');
    expect(resolveMoneyInSource('BANK', true, false)).toBe('BANK');
  });
});

describe('Money In filters and query', () => {
  it('detects active filters including trimmed search', () => {
    expect(hasActiveMoneyInFilters(cleanFilters)).toBe(false);
    expect(hasActiveMoneyInFilters({ ...cleanFilters, search: '   ' })).toBe(false);
    expect(hasActiveMoneyInFilters({ ...cleanFilters, search: 'REF-1' })).toBe(true);
    expect(hasActiveMoneyInFilters({ ...cleanFilters, source: 'MANUAL' })).toBe(true);
    expect(hasActiveMoneyInFilters({ ...cleanFilters, allocation: 'PARTIAL' })).toBe(true);
    expect(hasActiveMoneyInFilters({ ...cleanFilters, reconciliation: 'EXCEPTIONS' })).toBe(true);
    expect(hasActiveMoneyInFilters({ ...cleanFilters, tenderMethod: 'CASH' })).toBe(true);
    expect(hasActiveMoneyInFilters({ ...cleanFilters, sort: 'OLDEST' })).toBe(true);
  });

  it('builds a canonical receipt query without credit origin or empty search', () => {
    expect(buildMoneyInQuery({
      ...cleanFilters,
      page: 1,
      estateId: 'estate-1',
      period: '2026-12',
      startDate: '2026-12-01',
      endDate: '2026-12-31',
    })).toEqual({
      page: 1,
      limit: 20,
      estateId: 'estate-1',
      origin: undefined,
      search: undefined,
      sort: 'NEWEST',
      allocation: 'ALL',
      reconciliation: 'ALL',
      tenderMethod: undefined,
      period: '2026-12',
      startDate: '2026-12-01',
      endDate: '2026-12-31',
    });

    const filtered = buildMoneyInQuery({
      ...cleanFilters,
      source: 'MPESA',
      search: '  REF-9  ',
      tenderMethod: 'MPESA',
      allocation: 'UNALLOCATED',
      reconciliation: 'EXCEPTIONS',
      page: 3,
    });
    expect(filtered.origin).toBe('MPESA');
    expect(filtered.search).toBe('REF-9');
    expect(filtered.tenderMethod).toBe('MPESA');
    expect(filtered.allocation).toBe('UNALLOCATED');
    expect(filtered.reconciliation).toBe('EXCEPTIONS');
    expect(filtered.page).toBe(3);
  });
});
