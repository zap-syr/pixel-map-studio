import { describe, expect, it } from 'vitest';
import { densityCodec, lengthCodec, roundedCodec, weightCodec } from './fieldCodecs';
import { BIG_STEP, type NumberRules } from './numberInput';
import { KG_PER_LB, M_PER_FOOT, M_PER_INCH } from './units';

const size: NumberRules = { min: 0.1, max: 500, integer: false };

describe('a length field in meters', () => {
  const codec = lengthCodec('metric', 2, 0.1);

  it('reads numbers as before', () => {
    expect(codec.suffix).toBe('m');
    expect(codec.format(8.0004)).toBe('8');
    expect(codec.check('8,5', size)).toEqual({ kind: 'ok', value: 8.5 });
    expect(codec.check('1 000', size)).toEqual({ kind: 'error', message: 'Not a number' });
    expect(codec.check('0.05', size)).toEqual({ kind: 'error', message: 'min 0.1' });
    expect(codec.step(8, -1, size)).toBeCloseTo(7.9);
  });

  it('takes a value that reads the same as the same, so that the exact one is kept', () => {
    expect(codec.same(15.599999999, 15.6)).toBe(true);
    expect(codec.same(8.001, 8)).toBe(true);
    expect(codec.same(15.61, 15.6)).toBe(false);
    // Also without a revert handler, as in feet
    expect(codec.keepsOriginal).toBe(true);
  });

  it('takes feet and inches too', () => {
    expect(codec.check('26\' 3"', size)).toEqual({ kind: 'ok', value: 8.001 });
    expect(codec.check('3000\'', size)).toEqual({ kind: 'clamped', value: 500, limit: 'max' });
    expect(codec.check('1"', size)).toEqual({ kind: 'error', message: 'min 0.1' });
  });
});

describe('centimeters and millimeters', () => {
  it('are lengths in both units', () => {
    for (const units of ['metric', 'imperial'] as const) {
      const codec = lengthCodec(units, 2, 0.1);
      expect(codec.check('800 cm', size), units).toEqual({ kind: 'ok', value: 8 });
      expect(codec.check('800cm', size), units).toEqual({ kind: 'ok', value: 8 });
      expect(codec.check('8000 mm', size), units).toEqual({ kind: 'ok', value: 8 });
      // Half a mark is refused, so leaving it brings back the value from before
      expect(codec.check('800 c', size).kind, units).toBe('error');
      expect(typed(codec, '800 cm', size), units).toBe(8);
    }
  });
});

describe('a length field in feet', () => {
  const codec = lengthCodec('imperial', 2, 0.1);

  it('shows feet and inches without a suffix', () => {
    expect(codec.suffix).toBeUndefined();
    expect(codec.format(8)).toBe('26\' 3"');
    expect(codec.same(8, 8.001)).toBe(true);
    expect(codec.keepsOriginal).toBe(true);
    expect(codec.shown(9.144)).toBe(30);
  });

  it('compares the bounds as they read', () => {
    // 0.1 m reads 4", which is a little more than 0.1 m
    expect(codec.check('4"', size)).toMatchObject({ kind: 'ok' });
    expect(codec.check('3"', size)).toEqual({ kind: 'error', message: 'min 4"' });
    expect(codec.check('5000', size)).toEqual({ kind: 'clamped', value: 500, limit: 'max' });
    expect(codec.check('1640\' 5"', size)).toEqual({ kind: 'ok', value: 499.999 });
    expect(codec.notice(500)).toBe('max 1640\' 5"');
    expect(codec.clampedText(500)).toBeNull();
  });

  it('refuses nothing and below where the value must be above zero', () => {
    const tiny: NumberRules = { min: 0.01, max: 100, integer: false };
    expect(codec.check('0', tiny).kind).toBe('error');
    expect(codec.check('26 3', size).kind).toBe('error');
  });

  it('steps an inch, a foot with Shift, from the whole inch', () => {
    expect(codec.step(8, 1, size)).toBeCloseTo(316 * M_PER_INCH);
    expect(codec.step(8, -1, size)).toBeCloseTo(314 * M_PER_INCH);
    expect(codec.step(8, BIG_STEP, size)).toBeCloseTo(327 * M_PER_INCH);
    expect(codec.step(0.1, -BIG_STEP, size)).toBe(0.1);
  });
});

/** What a field holds after `text` was typed key by key: every step that reads as a value is committed. */
function typed(codec: ReturnType<typeof lengthCodec>, text: string, rules: NumberRules) {
  let field = '';
  let value: number | null = null;
  for (const key of text) {
    field += key;
    const check = codec.check(field, rules);
    if (check.kind === 'error') continue;
    value = check.value;
    if (check.kind === 'clamped') field = codec.clampedText(check.value) ?? field;
  }
  return value;
}

describe('a length with its mark typed above the maximum', () => {
  const cell: NumberRules = { min: 0.05, max: 10, integer: false };

  it('keeps what is being typed, in both units', () => {
    for (const units of ['metric', 'imperial'] as const) {
      const codec = lengthCodec(units, 2, 0.1);
      expect(codec.clampedText(500), units).toBeNull();
      expect(typed(codec, '600"', size), units).toBe(15.24);
      expect(typed(codec, '315"', size), units).toBe(8.001);
      expect(typed(codec, '30"', cell), units).toBe(0.762);
      expect(typed(codec, '8000 mm', size), units).toBe(8);
      expect(typed(codec, '1200 mm', size), units).toBe(1.2);
    }
  });
});

describe('a rounded codec', () => {
  const codec = roundedCodec(lengthCodec('imperial'), (value) => +value.toFixed(3));

  it('rounds what is typed or stepped, and a value read the same is the same', () => {
    expect(codec.check('4\' 1"', size)).toEqual({ kind: 'ok', value: 1.245 });
    expect(codec.step(1.23456, 1, size)).toBe(1.27);
    expect(codec.step(1.27, -1, size)).toBe(1.245);
    expect(codec.same(1.245, 1.23456)).toBe(true);
    expect(codec.check('text', size).kind).toBe('error');
  });
});

describe('a weight field', () => {
  const rules: NumberRules = { min: 0, max: 10_000, integer: false };

  it('is a plain one in kg', () => {
    expect(weightCodec('metric').suffix).toBe('kg');
    expect(weightCodec('metric').format(8.1)).toBe('8.1');
  });

  it('shows pounds and stores kg', () => {
    const codec = weightCodec('imperial');
    expect(codec.suffix).toBe('lb');
    expect(codec.format(8.1)).toBe('17.9');
    expect(codec.check('17.9', rules)).toEqual({ kind: 'ok', value: expect.closeTo(17.9 * KG_PER_LB, 6) });
    expect(codec.same(8.1, 8.119)).toBe(true);
    expect(codec.keepsOriginal).toBe(true);
  });
});

describe('a density field', () => {
  const rules: NumberRules = { min: 1, max: 10_000, integer: false };

  it('shows px per foot and stores px per meter', () => {
    const codec = densityCodec('imperial');
    expect(codec.suffix).toBe('px/ft');
    expect(codec.format(270)).toBe('82.3');
    expect(codec.check('82.3', rules)).toEqual({ kind: 'ok', value: expect.closeTo(82.3 / M_PER_FOOT, 6) });
    expect(densityCodec('metric').format(270)).toBe('270');
  });
});
