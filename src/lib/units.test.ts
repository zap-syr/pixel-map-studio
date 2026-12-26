import { describe, expect, it } from 'vitest';
import {
  formatFeet,
  formatFeetForFileName,
  formatLength,
  formatSize,
  formatTotalWeight,
  formatWeight,
  hasLengthMark,
  M_PER_FOOT,
  M_PER_INCH,
  parseLength,
} from './units';

describe('feet and inches', () => {
  it('rounds to the nearest inch and leaves out a zero part', () => {
    expect(formatFeet(8)).toBe('26\' 3"');
    expect(formatFeet(4.5)).toBe('14\' 9"');
    expect(formatFeet(30 * M_PER_FOOT)).toBe('30\'');
    expect(formatFeet(9 * M_PER_INCH)).toBe('9"');
    expect(formatFeet(0)).toBe('0');
    expect(formatFeet(-1)).toBe('-3\' 3"');
    // Less than half an inch below zero is no negative length
    expect(formatFeet(-0.01)).toBe('0');
  });

  it('writes a file name without the marks', () => {
    expect(formatFeetForFileName(10)).toBe('32ft10in');
    expect(formatFeetForFileName(30 * M_PER_FOOT)).toBe('30ft');
  });
});

describe('what is shown', () => {
  it('keeps metric text as it was', () => {
    expect(formatLength(1.5, 'metric')).toBe('1.5 m');
    expect(formatSize(8, 4.5, 'metric')).toBe('8 x 4.5 m');
    expect(formatSize(10.3344, 4, 'metric', (v) => String(+v.toFixed(3)))).toBe('10.334 x 4 m');
    expect(formatWeight(8.1, 'metric')).toBe('8.1 kg');
    expect(formatTotalWeight(1680.4, 'metric')).toBe('1,680 kg');
  });

  it('converts for feet and pounds', () => {
    expect(formatLength(1.5, 'imperial')).toBe('4\' 11"');
    expect(formatSize(8, 4.5, 'imperial')).toBe('26\' 3" x 14\' 9"');
    expect(formatWeight(8.1, 'imperial')).toBe('17.9 lb');
    expect(formatTotalWeight(680, 'imperial')).toBe('1,499 lb');
  });
});

describe('what is typed', () => {
  const meters = (text: string, units: 'metric' | 'imperial' = 'imperial') => {
    const length = parseLength(text, units);
    return length.kind === 'ok' ? length.meters : length.message;
  };

  it('takes feet and inches in their forms', () => {
    const wanted = 8.001;
    for (const text of ['26\' 3"', '26\'3"', '26\' 3', '26ft 3in', '26 ft 3 inches', '26.25\'', '26.25', '26,25', '315"', '315 in']) {
      expect(meters(text), text).toBe(wanted);
    }
    expect(meters('-3\' 3"')).toBeCloseTo(-0.9906);
    expect(meters('30\'')).toBe(9.144);
  });

  it('takes the marks a keyboard puts in by itself', () => {
    expect(meters('26\u2019 3\u201d')).toBe(8.001);
    expect(meters('26\u2032 3\u2033')).toBe(8.001);
    expect(meters('26\' 3\'\'')).toBe(8.001);
  });

  it('takes metric texts in either setting, and a bare number in the unit of the setting', () => {
    expect(meters('8 m')).toBe(8);
    expect(meters('8000 mm')).toBe(8);
    expect(meters('8,5 m', 'metric')).toBe(8.5);
    expect(meters('8', 'metric')).toBe(8);
    expect(meters('26\' 3"', 'metric')).toBe(8.001);
    expect(meters('8')).toBe(2.4384);
  });

  it('says what is wrong', () => {
    expect(meters('')).toBe('Required');
    expect(meters('26 3')).toBe('Use 26\' 3"');
    expect(meters('26\' 15"')).toBe('Use 27\' 3"');
    for (const text of ['text', '1 000', '25,000', '26\'\' \' 3', '3 4 5', '1e3']) {
      expect(meters(text), text).toBe('Not a length');
    }
  });

  it('refuses an apostrophe that separates thousands', () => {
    expect(meters('1\'000')).toBe('Use 1000\'');
    expect(meters('12\u2019000')).toBe('Use 12000\'');
    expect(meters('1\'000 ft')).toBe('Use 1000 ft');
    expect(meters('1\'000\'000')).toBe('Use 1000000\'');
    expect(meters('1\'000', 'metric')).toBe('Use 1000');
    // An inch part has one or two digits
    expect(meters('1\'00')).toBe(0.3048);
  });

  it('knows whether a text says its unit', () => {
    for (const text of ['26\'', '3"', '26\u2019', '8 m', '800 cm', '8000mm', '5 ft', '12 in']) expect(hasLengthMark(text), text).toBe(true);
    for (const text of ['8', '8,5', '1 000', 'from', '']) expect(hasLengthMark(text), text).toBe(false);
  });
});
