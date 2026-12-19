// Display helpers for backend-owned period comparisons. The backend computes
// current, previous, delta and direction; the UI only formats those values.
import type { AmountComparison, RateComparison } from '@/lib/api/reports';
import { formatCents, UNAVAILABLE } from './currency';

export type ComparisonTone = 'positive' | 'negative' | 'neutral' | 'muted';

export interface ComparisonDescription {
  available: boolean;
  text: string;
  caption: string;
  reason?: string;
  tone: ComparisonTone;
}

function toneFor(direction: 'up' | 'down' | 'flat' | null, higherIsBetter: boolean): ComparisonTone {
  if (direction === 'flat') return 'neutral';
  if (!direction) return 'muted';
  const good = (direction === 'up') === higherIsBetter;
  return good ? 'positive' : 'negative';
}

export function describeAmountComparison(
  comparison: AmountComparison | null | undefined
): ComparisonDescription | null {
  if (!comparison) return null;
  if (!comparison.available) {
    return {
      available: false,
      text: UNAVAILABLE,
      caption: comparison.reason || 'No previous-period comparison available.',
      reason: comparison.reason,
      tone: 'muted',
    };
  }
  const delta = comparison.deltaCents;
  if (typeof delta !== 'number') {
    return {
      available: false,
      text: UNAVAILABLE,
      caption: comparison.reason || 'No previous-period comparison available.',
      reason: comparison.reason,
      tone: 'muted',
    };
  }
  const direction = comparison.direction;
  if (direction === 'flat' || delta === 0) {
    return { available: true, text: 'No change', caption: 'vs previous period', tone: 'neutral' };
  }
  const sign = delta > 0 ? '+' : '−';
  const percent = typeof comparison.deltaPercent === 'number'
    ? ` (${comparison.deltaPercent > 0 ? '+' : ''}${comparison.deltaPercent}%)`
    : '';
  return {
    available: true,
    text: `${sign}${formatCents(Math.abs(delta))}${percent}`,
    caption: 'vs previous period',
    tone: toneFor(direction, comparison.higherIsBetter),
  };
}

export function describeRateComparison(
  comparison: RateComparison | null | undefined
): ComparisonDescription | null {
  if (!comparison) return null;
  if (!comparison.available) {
    return {
      available: false,
      text: UNAVAILABLE,
      caption: comparison.reason || 'No previous-period comparison available.',
      reason: comparison.reason,
      tone: 'muted',
    };
  }
  const points = comparison.deltaPoints;
  if (typeof points !== 'number') {
    return {
      available: false,
      text: UNAVAILABLE,
      caption: comparison.reason || 'No previous-period comparison available.',
      reason: comparison.reason,
      tone: 'muted',
    };
  }
  if (comparison.direction === 'flat' || points === 0) {
    return { available: true, text: 'No change', caption: 'vs previous period', tone: 'neutral' };
  }
  const sign = points > 0 ? '+' : '−';
  return {
    available: true,
    text: `${sign}${Math.abs(points)} pts`,
    caption: 'vs previous period',
    tone: toneFor(comparison.direction, comparison.higherIsBetter),
  };
}
