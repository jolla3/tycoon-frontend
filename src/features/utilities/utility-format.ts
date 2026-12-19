// Exact utility display/input helpers.
//
// The backend stores readings scaled by 1,000 (3 decimal places) and rates in
// milli-cents per unit (5 decimal places of currency, e.g. KES 4.50 =
// 450,000). Inputs are validated strictly and sent as decimal strings so the
// server performs the authoritative parsing and BigInt charge arithmetic.
import { UNAVAILABLE } from '@/lib/formatting/currency';

export const READING_DECIMALS = 3;
export const RATE_DECIMALS = 5;

export interface DecimalParseResult {
  value: number | null;
  error: string | null;
}

/** Parse a non-negative decimal with at most `decimals` places into a safe integer scale. */
export function parseScaledDecimal(raw: string, decimals: number, field: string): DecimalParseResult {
  const text = String(raw ?? '').trim();
  if (!text) return { value: null, error: `${field} is required` };
  if (!/^\d+(?:\.\d+)?$/.test(text)) {
    return { value: null, error: `${field} must be a non-negative decimal (digits and one decimal point)` };
  }
  const parts = text.split('.');
  const whole = parts[0] ?? '';
  const frac = parts[1] ?? '';
  if (frac.length > decimals) {
    return { value: null, error: `${field} must have at most ${decimals} decimal places` };
  }
  if (whole.length > 15) return { value: null, error: `${field} is too large` };
  let scaled: bigint;
  try {
    scaled = BigInt(whole) * (10n ** BigInt(decimals)) + BigInt((frac + '0'.repeat(decimals)).slice(0, decimals) || '0');
  } catch {
    return { value: null, error: `${field} is not a valid number` };
  }
  if (scaled > BigInt(Number.MAX_SAFE_INTEGER)) {
    return { value: null, error: `${field} exceeds the safe integer range` };
  }
  return { value: Number(scaled), error: null };
}

export function validateReadingInput(raw: string): string | null {
  return parseScaledDecimal(raw, READING_DECIMALS, 'Reading').error;
}

export function validateRateInput(raw: string): string | null {
  const parsed = parseScaledDecimal(raw, RATE_DECIMALS, 'Rate');
  if (parsed.error) return parsed.error;
  if (parsed.value === 0) return 'Rate must be greater than zero';
  return null;
}

/** Parse a KES amount string into integer cents. Rejects negative/zero when not allowed. */
export function parseMoneyToCents(raw: string, opts: { allowZero?: boolean; field?: string } = {}): { cents: number | null; error: string | null } {
  const field = opts.field ?? 'Amount';
  const parsed = parseScaledDecimal(raw, 2, field);
  if (parsed.error) return { cents: null, error: parsed.error };
  if (!opts.allowZero && parsed.value === 0) return { cents: null, error: `${field} must be greater than zero` };
  return { cents: parsed.value, error: null };
}

/**
 * Format a scaled integer with a fixed number of decimal places, or null when
 * the input is not a safe integer. Uses integer arithmetic only (no floats).
 */
export function formatScaled(value: number | null | undefined, decimals: number): string | null {
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) return null;
  const negative = value < 0;
  const abs = BigInt(negative ? -value : value);
  const base = 10n ** BigInt(decimals);
  const whole = abs / base;
  const frac = String(abs % base).padStart(decimals, '0');
  return `${negative ? '-' : ''}${whole}.${frac}`;
}

/** Readings and consumption always render with exactly 3 decimal places. */
export function formatMilliFixed(milli: number | null | undefined): string {
  const text = formatScaled(milli, READING_DECIMALS);
  return text ?? UNAVAILABLE;
}

/** Rate per unit in currency major units: exact up to 5 decimals, trailing zeros trimmed. */
export function formatRatePerUnit(rateMilliCentsPerUnit: number | null | undefined, currency = 'KES'): string {
  const fixed = formatScaled(rateMilliCentsPerUnit, RATE_DECIMALS);
  if (fixed === null) return UNAVAILABLE;
  const trimmed = fixed.includes('.') ? fixed.replace(/0+$/, '').replace(/\.$/, '') : fixed;
  return `${currency} ${trimmed}`;
}

export function utilityUnit(utilityType: string | null | undefined, unitLabel?: string | null): string {
  if (unitLabel) return unitLabel;
  return utilityType === 'ELECTRICITY' ? 'kWh' : 'm³';
}

export function centsToKesInput(cents: number | null | undefined): string {
  if (typeof cents !== 'number' || !Number.isSafeInteger(cents)) return '';
  const negative = cents < 0;
  const abs = Math.abs(cents);
  return `${negative ? '-' : ''}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

export function validateBaselineForFirstReading(hasPreviousApproved: boolean, baselineReason: string): string | null {
  if (!hasPreviousApproved && !baselineReason) {
    return 'First reading requires a baseline reason (INITIAL, METER_REPLACED, MOVE_IN or CORRECTION)';
  }
  return null;
}
