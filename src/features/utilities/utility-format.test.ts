import { describe, expect, it } from 'vitest';
import {
  centsToKesInput,
  formatMilliFixed,
  formatRatePerUnit,
  parseMoneyToCents,
  parseScaledDecimal,
  utilityUnit,
  validateBaselineForFirstReading,
  validateRateInput,
  validateReadingInput,
} from './utility-format';

describe('utility decimal input validation', () => {
  it('accepts up to 3 decimal places for readings and rejects excess precision', () => {
    expect(parseScaledDecimal('12.345', 3, 'Reading')).toEqual({ value: 12345, error: null });
    expect(parseScaledDecimal('0', 3, 'Reading')).toEqual({ value: 0, error: null });
    expect(validateReadingInput('12.345')).toBeNull();
    expect(validateReadingInput('12.3456')).toMatch(/at most 3/);
    expect(validateReadingInput('-1')).toMatch(/non-negative/);
    expect(validateReadingInput('1e3')).toMatch(/non-negative/);
    expect(validateReadingInput('')).toMatch(/required/);
  });

  it('accepts up to 5 decimal places for rates and rejects zero', () => {
    expect(parseScaledDecimal('4.5', 5, 'Rate')).toEqual({ value: 450000, error: null });
    expect(validateRateInput('4.50001')).toBeNull();
    expect(validateRateInput('4.123456')).toMatch(/at most 5/);
    expect(validateRateInput('0')).toMatch(/greater than zero/);
  });

  it('rejects amounts beyond safe integer', () => {
    expect(parseScaledDecimal('99999999999999999999', 3, 'Reading').error).toMatch(/too large|safe/);
  });

  it('parses money to cents strictly', () => {
    expect(parseMoneyToCents('1500.50')).toEqual({ cents: 150050, error: null });
    expect(parseMoneyToCents('0')).toEqual({ cents: null, error: 'Amount must be greater than zero' });
    expect(parseMoneyToCents('0', { allowZero: true })).toEqual({ cents: 0, error: null });
    expect(parseMoneyToCents('1.234').error).toMatch(/at most 2/);
  });
});

describe('utility display formatting', () => {
  it('renders milli-units with exactly 3 decimals using integer math', () => {
    expect(formatMilliFixed(12345)).toBe('12.345');
    expect(formatMilliFixed(12340)).toBe('12.340');
    expect(formatMilliFixed(0)).toBe('0.000');
    expect(formatMilliFixed(null)).toBe('Not available');
  });

  it('renders rates from milli-cents per unit without float artifacts', () => {
    expect(formatRatePerUnit(450000)).toBe('KES 4.5');
    expect(formatRatePerUnit(412345)).toBe('KES 4.12345');
    expect(formatRatePerUnit(null)).toBe('Not available');
  });

  it('uses distinct units for water and electricity', () => {
    expect(utilityUnit('WATER')).toBe('m³');
    expect(utilityUnit('ELECTRICITY')).toBe('kWh');
    expect(utilityUnit('WATER', 'm3 custom')).toBe('m3 custom');
  });

  it('formats cents back into a KES input string', () => {
    expect(centsToKesInput(150050)).toBe('1500.50');
    expect(centsToKesInput(5)).toBe('0.05');
  });

  it('requires a baseline reason for the first reading only', () => {
    expect(validateBaselineForFirstReading(false, '')).toMatch(/baseline reason/);
    expect(validateBaselineForFirstReading(false, 'INITIAL')).toBeNull();
    expect(validateBaselineForFirstReading(true, '')).toBeNull();
  });
});
