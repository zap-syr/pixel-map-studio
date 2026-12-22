import { describe, expect, it } from 'vitest';
import { clampNotice, describeBadInput, validateNumberInput } from './numberInput';

const whole = { min: 1, max: 1000, integer: true };

describe('validateNumberInput', () => {
  it('accepts numbers in range', () => {
    expect(validateNumberInput('20', whole)).toEqual({ kind: 'ok', value: 20 });
    expect(validateNumberInput('1', whole)).toEqual({ kind: 'ok', value: 1 });
    expect(validateNumberInput('1000', whole)).toEqual({ kind: 'ok', value: 1000 });
    expect(validateNumberInput('007', whole)).toEqual({ kind: 'ok', value: 7 });
  });

  it('reports an empty or non-numeric field and commits nothing', () => {
    expect(validateNumberInput('', whole)).toEqual({ kind: 'error', message: 'Required' });
    expect(validateNumberInput('   ', whole)).toEqual({ kind: 'error', message: 'Required' });
    expect(validateNumberInput('abc', whole)).toEqual({ kind: 'error', message: 'Not a number' });
    expect(validateNumberInput('Infinity', whole)).toEqual({ kind: 'error', message: 'Not a number' });
  });

  it('says "Number too large" for an overflow', () => {
    expect(validateNumberInput('1e999', whole)).toEqual({ kind: 'error', message: 'Number too large' });
    expect(validateNumberInput('9'.repeat(400), whole)).toEqual({ kind: 'error', message: 'Number too large' });
  });

  it('treats a value below the minimum as an error, not a clamp', () => {
    expect(validateNumberInput('0', whole)).toEqual({ kind: 'error', message: 'min 1' });
    expect(validateNumberInput('1', { min: 16, integer: true })).toEqual({ kind: 'error', message: 'min 16' });
    expect(validateNumberInput('-5', whole)).toEqual({ kind: 'error', message: 'min 1' });
  });

  it('clamps a value above the maximum', () => {
    expect(validateNumberInput('1001', whole)).toEqual({ kind: 'clamped', value: 1000, limit: 'max' });
    expect(validateNumberInput('999999', whole)).toEqual({ kind: 'clamped', value: 1000, limit: 'max' });
    expect(validateNumberInput('1000.5', whole)).toEqual({ kind: 'clamped', value: 1000, limit: 'max' });
  });

  it('rejects decimals in a whole-number field and accepts them otherwise', () => {
    expect(validateNumberInput('2.5', whole)).toEqual({ kind: 'error', message: 'Whole number' });
    expect(validateNumberInput('2.5', { min: 1, integer: false })).toEqual({ kind: 'ok', value: 2.5 });
  });

  it('has no lower or upper bound when null or missing', () => {
    expect(validateNumberInput('-40', { min: null, integer: true })).toEqual({ kind: 'ok', value: -40 });
    expect(validateNumberInput('99999999', { integer: true })).toEqual({ kind: 'ok', value: 99999999 });
  });
});

describe('describeBadInput', () => {
  it('reports an overflow after a long exponent and a plain bad number otherwise', () => {
    expect(describeBadInput('1e30')).toBe('Number too large');
    expect(describeBadInput('2E+45')).toBe('Number too large');
    expect(describeBadInput('1')).toBe('Not a number');
    expect(describeBadInput('1e5')).toBe('Not a number');
    expect(describeBadInput('')).toBe('Not a number');
  });
});

describe('clampNotice', () => {
  it('names the limit', () => {
    expect(clampNotice(1000)).toBe('max 1000');
  });
});
