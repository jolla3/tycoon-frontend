// src/features/payments/money-in.ts
//
// Pure Money In filter state helpers. The backend remains authoritative for
// all totals, breakdowns and page results.

import type {
  MoneyInAllocationFilter,
  MoneyInQuery,
  MoneyInReconciliationFilter,
  MoneyInSort,
  TenderMethod,
} from '@/lib/api/payments';

export type MoneyInSource = 'ALL' | 'MANUAL' | 'MPESA' | 'BANK';

export interface MoneyInFilterState {
  source: MoneyInSource;
  search: string;
  sort: MoneyInSort;
  allocation: MoneyInAllocationFilter;
  reconciliation: MoneyInReconciliationFilter;
  tenderMethod: TenderMethod | '';
}

/** Source tabs available to the current capability state. Manual is always available. */
export function visibleMoneyInSources(hasBanking: boolean, hasMpesa: boolean): MoneyInSource[] {
  return [
    'ALL',
    'MANUAL',
    ...(hasMpesa ? (['MPESA'] as MoneyInSource[]) : []),
    ...(hasBanking ? (['BANK'] as MoneyInSource[]) : []),
  ];
}

/** Never keep a source tab selected after its capability is lost. */
export function resolveMoneyInSource(
  source: MoneyInSource,
  hasBanking: boolean,
  hasMpesa: boolean
): MoneyInSource {
  return visibleMoneyInSources(hasBanking, hasMpesa).includes(source) ? source : 'ALL';
}

export function hasActiveMoneyInFilters(filters: MoneyInFilterState): boolean {
  return (
    resolveMoneyInSource(filters.source, true, true) !== 'ALL' ||
    Boolean(filters.search.trim()) ||
    filters.sort !== 'NEWEST' ||
    filters.allocation !== 'ALL' ||
    filters.reconciliation !== 'ALL' ||
    Boolean(filters.tenderMethod)
  );
}

export interface BuildMoneyInQueryInput extends MoneyInFilterState {
  page: number;
  estateId?: string | null;
  period?: string;
  startDate?: string;
  endDate?: string;
}

/** Build the GET /payments query; NEVER sends origin=CREDIT. */
export function buildMoneyInQuery(input: BuildMoneyInQueryInput): MoneyInQuery {
  return {
    page: input.page,
    limit: 20,
    estateId: input.estateId || undefined,
    origin: input.source === 'ALL' ? undefined : input.source,
    search: input.search.trim() || undefined,
    sort: input.sort,
    allocation: input.allocation,
    reconciliation: input.reconciliation,
    tenderMethod: input.tenderMethod || undefined,
    period: input.period,
    startDate: input.startDate,
    endDate: input.endDate,
  };
}
