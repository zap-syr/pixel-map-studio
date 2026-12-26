import { describe, expect, it } from 'vitest';
import { isNameOrCopy, nextCopyName } from './copyName';

describe('isNameOrCopy', () => {
  it('knows a name and the copies of it, in that direction only', () => {
    for (const name of ['A', 'A COPY', 'A COPY 2']) expect(isNameOrCopy(name, 'A'), name).toBe(true);
    expect(isNameOrCopy('A COPY 2', 'A COPY')).toBe(true);
    expect(isNameOrCopy('A', 'A COPY')).toBe(false);
    for (const name of ['AB', 'B COPY', 'A COPY 1', 'ACOPY']) expect(isNameOrCopy(name, 'A'), name).toBe(false);
    const long = 'x'.repeat(100);
    expect(isNameOrCopy(nextCopyName(long, [long]), long)).toBe(true);
  });
});

describe('nextCopyName', () => {
  it('appends COPY to a plain name', () => {
    expect(nextCopyName('Wall', ['Wall'])).toBe('Wall COPY');
  });

  it('numbers further copies from 2', () => {
    expect(nextCopyName('Wall', ['Wall', 'Wall COPY'])).toBe('Wall COPY 2');
    expect(nextCopyName('Wall', ['Wall', 'Wall COPY', 'Wall COPY 2'])).toBe('Wall COPY 3');
  });

  it('replaces the suffix of a copy instead of repeating it', () => {
    expect(nextCopyName('Wall COPY', ['Wall', 'Wall COPY'])).toBe('Wall COPY 2');
    expect(nextCopyName('Wall COPY 2', ['Wall COPY', 'Wall COPY 2'])).toBe('Wall COPY 3');
  });

  it('takes the first free number', () => {
    expect(nextCopyName('Wall COPY 3', ['Wall COPY', 'Wall COPY 3'])).toBe('Wall COPY 2');
    expect(nextCopyName('Wall COPY 2', ['Wall COPY 2'])).toBe('Wall COPY');
  });

  it('keeps COPY that is part of the name itself', () => {
    expect(nextCopyName('PHOTOCOPY', ['PHOTOCOPY'])).toBe('PHOTOCOPY COPY');
    expect(nextCopyName('COPY', ['COPY'])).toBe('COPY COPY');
    expect(nextCopyName('Wall COPY A', ['Wall COPY A'])).toBe('Wall COPY A COPY');
  });

  it('treats only 2 to 99 as a copy index', () => {
    expect(nextCopyName('Backup COPY 2019', ['Backup COPY 2019'])).toBe('Backup COPY 2019 COPY');
    expect(nextCopyName('Wall COPY 100', ['Wall COPY 100'])).toBe('Wall COPY 100 COPY');
    expect(nextCopyName('Wall COPY 1', ['Wall COPY 1'])).toBe('Wall COPY 1 COPY');
    expect(nextCopyName('Wall COPY 99', ['Wall COPY 99'])).toBe('Wall COPY');
    expect(nextCopyName('Wall COPY 10', ['Wall COPY', 'Wall COPY 10'])).toBe('Wall COPY 2');
  });

  it('stays within the length a loaded name keeps, and unique', () => {
    const long = 'A'.repeat(100);
    const taken = [long];
    for (let i = 0; i < 12; i++) {
      const name = nextCopyName(taken.at(-1)!, taken);
      expect(name.length).toBeLessThanOrEqual(100);
      expect(taken).not.toContain(name);
      taken.push(name);
    }
    expect(taken[1]).toBe(`${'A'.repeat(95)} COPY`);
    expect(taken[2]).toBe(`${'A'.repeat(93)} COPY 2`);
  });

  it('cuts no character in half', () => {
    const name = `${'A'.repeat(94)}\uD83D\uDE00B`;
    expect(nextCopyName(name, [name])).toBe(`${'A'.repeat(94)} COPY`);
  });

  it('handles an empty name', () => {
    expect(nextCopyName('', [''])).toBe('COPY');
    expect(nextCopyName('', ['', 'COPY'])).toBe('COPY 2');
  });
});
