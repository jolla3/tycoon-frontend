import { describe, expect, it } from 'vitest';
import { describeAmountComparison, describeRateComparison } from './comparison';

describe('comparison display helpers', () => {
  it('never turns an unavailable comparison into zero or no change', () => {
    const result = describeAmountComparison({
      available: false,
      currentCents: 5000,
      previousCents: null,
      deltaCents: null,
      deltaPercent: null,
      direction: null,
      higherIsBetter: true,
      reason: 'No charges were recorded for the previous period, so an amount comparison is not defined.',
    });
    expect(result?.available).toBe(false);
    expect(result?.text).toBe('Not available');
    expect(result?.caption).toMatch(/previous period/i);
    expect(result?.tone).toBe('muted');
  });

  it('formats amount comparisons with backend direction tone', () => {
    const up = describeAmountComparison({
      available: true, currentCents: 12500, previousCents: 10000, deltaCents: 2500, deltaPercent: 25,
      direction: 'up', higherIsBetter: true,
    });
    expect(up).toMatchObject({ available: true, text: '+KES 25 (+25%)', tone: 'positive' });
    const bad = describeAmountComparison({
      available: true, currentCents: 12000, previousCents: 10000, deltaCents: 2000, deltaPercent: 20,
      direction: 'up', higherIsBetter: false,
    });
    expect(bad?.tone).toBe('negative');
    const flat = describeAmountComparison({
      available: true, currentCents: 10000, previousCents: 10000, deltaCents: 0, deltaPercent: 0,
      direction: 'flat', higherIsBetter: true,
    });
    expect(flat).toMatchObject({ text: 'No change', tone: 'neutral' });
    expect(describeAmountComparison(undefined)).toBeNull();
  });

  it('formats rate comparisons in percentage points and preserves unavailable reasons', () => {
    const up = describeRateComparison({
      available: true, currentPercent: 62.5, previousPercent: 50, deltaPoints: 12.5,
      direction: 'up', higherIsBetter: true,
    });
    expect(up).toMatchObject({ text: '+12.5 pts', tone: 'positive' });
    const unavailable = describeRateComparison({
      available: false, currentPercent: null, previousPercent: 50, deltaPoints: null,
      direction: null, higherIsBetter: true, reason: 'No billed charges were recorded for the selected period, so a collection rate is not defined.',
    });
    expect(unavailable?.text).toBe('Not available');
    expect(unavailable?.caption).toMatch(/selected period/i);
  });
});
