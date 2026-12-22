import { describe, expect, it } from 'vitest';
import { nextCopyName } from './copyName';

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

  it('handles an empty name', () => {
    expect(nextCopyName('', [''])).toBe('COPY');
    expect(nextCopyName('', ['', 'COPY'])).toBe('COPY 2');
  });
});
