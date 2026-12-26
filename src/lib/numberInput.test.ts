import { describe, expect, it } from 'vitest';
import {
  clampNotice, getDueWrite, getKeyStep, getStepBase, isGroupedText, stepNumber, validateNumberInput,
} from './numberInput';

const whole = { min: 1, max: 1000, integer: true };
const decimal = { min: 0, max: 100, integer: false };

describe('getKeyStep', () => {
  const key = (k: string, mods: { shiftKey?: boolean; ctrlKey?: boolean } = {}) =>
    getKeyStep({ key: k, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, ...mods });

  it('maps the arrows to a step, ten times as large with Shift', () => {
    expect(key('ArrowUp')).toBe(1);
    expect(key('ArrowDown', { shiftKey: true })).toBe(-10);
  });

  it('leaves other keys and shortcuts alone', () => {
    expect(key('ArrowLeft')).toBeNull();
    expect(key('ArrowUp', { ctrlKey: true })).toBeNull();
  });
});

describe('getStepBase', () => {
  it('starts from the typed text when it is valid', () => {
    expect(getStepBase('50', 20, whole)).toBe(50);
  });

  it('starts from the committed value when the text cannot be used', () => {
    for (const text of [null, '', 'abc', '0', '2.5', '5000']) {
      expect(getStepBase(text, 20, whole)).toBe(20);
    }
  });
});

describe('getDueWrite', () => {
  it('writes the clamped value over what was typed', () => {
    expect(getDueWrite('500', '500', '2000')).toBe('500');
    expect(getDueWrite('500', '500', '500')).toBeNull();
  });

  it('writes nothing once the field was left or the value or its unit changed', () => {
    expect(getDueWrite(null, '500', '2000')).toBeNull();
    // Undone elsewhere, or switched to feet
    expect(getDueWrite('500', '10.123', '600')).toBeNull();
    expect(getDueWrite('500', '1640\' 5"', '600')).toBeNull();
  });
});

describe('stepNumber', () => {
  it('adds the step and stops at the bounds', () => {
    expect(stepNumber(5, 1, whole)).toBe(6);
    expect(stepNumber(5, -10, whole)).toBe(1);
    expect(stepNumber(995, 10, whole)).toBe(1000);
    expect(stepNumber(1000, 1, whole)).toBe(1000);
  });

  it('steps an out-of-range value into range', () => {
    expect(stepNumber(0, -1, whole)).toBe(1);
    expect(stepNumber(5000, 1, whole)).toBe(1000);
  });

  it('has no bound on a side without a limit', () => {
    expect(stepNumber(-5, -1, { min: null, integer: true })).toBe(-6);
  });

  it('avoids float noise in decimal fields', () => {
    expect(stepNumber(0.2, 0.1, decimal)).toBe(0.3);
    expect(stepNumber(1.1, 1, decimal)).toBe(2.1);
    expect(stepNumber(1e-7, 1, decimal)).toBe(1.0000001);
  });
});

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

  it('takes a comma and a point alike', () => {
    for (const text of ['2,5', '2.5', ' 2,5 ']) {
      expect(validateNumberInput(text, decimal)).toEqual({ kind: 'ok', value: 2.5 });
      expect(validateNumberInput(text, whole)).toEqual({ kind: 'error', message: 'Whole number' });
    }
    expect(validateNumberInput(',5', decimal)).toEqual({ kind: 'ok', value: 0.5 });
    expect(validateNumberInput('2,', decimal)).toEqual({ kind: 'ok', value: 2 });
    expect(validateNumberInput('0,125', decimal)).toEqual({ kind: 'ok', value: 0.125 });
    expect(validateNumberInput('2,0', whole)).toEqual({ kind: 'error', message: 'Whole number' });
  });

  it('reads one separator as the decimal one, whatever the number of digits after it', () => {
    const wide = { min: 0, integer: false };
    for (const [text, value] of [
      ['166.667', 166.667],
      ['166,667', 166.667],
      ['3.125', 3.125],
      ['1,125', 1.125],
      ['1.500', 1.5],
      ['1.000', 1],
      ['1,0000', 1],
    ] as const) {
      expect(validateNumberInput(text, wide)).toEqual({ kind: 'ok', value });
    }
    expect(validateNumberInput('1,125', whole)).toEqual({ kind: 'error', message: 'Whole number' });
  });

  it('rejects group separators', () => {
    for (const rules of [whole, decimal]) {
      for (const text of ['1,000', '25,000', '1,000.5', '1.000,5', '1 000', '1,000,000', "1'000"]) {
        expect(validateNumberInput(text, rules)).toEqual({ kind: 'error', message: 'Not a number' });
      }
      for (const text of ['2..5', '2,,5', ',', '0x10']) {
        expect(validateNumberInput(text, rules)).toEqual({ kind: 'error', message: 'Not a number' });
      }
    }
  });

  it('knows a grouped number from other wrong text', () => {
    for (const text of ['1,000', '25,000', '1,000.5', '1.000,5', '1 000', "1'000"]) expect(isGroupedText(text)).toBe(true);
    for (const text of ['', '2,5', '1.500', '1,125', '1,', '2..5', 'abc', '12a']) expect(isGroupedText(text)).toBe(false);
  });

  it('has no lower or upper bound when null or missing', () => {
    expect(validateNumberInput('-40', { min: null, integer: true })).toEqual({ kind: 'ok', value: -40 });
    expect(validateNumberInput('99999999', { integer: true })).toEqual({ kind: 'ok', value: 99999999 });
  });
});

describe('clampNotice', () => {
  it('names the limit', () => {
    expect(clampNotice(1000)).toBe('max 1000');
  });
});
