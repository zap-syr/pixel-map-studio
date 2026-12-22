import { describe, expect, it } from 'vitest';
import { formatCount, nextNumberedName } from './names';

describe('formatCount', () => {
  it('picks the noun by the count', () => {
    expect(formatCount(0, 'screen')).toBe('0 screens');
    expect(formatCount(1, 'screen')).toBe('1 screen');
    expect(formatCount(2, 'canvas', 'canvases')).toBe('2 canvases');
  });
});

describe('nextNumberedName', () => {
  it('starts at 1', () => {
    expect(nextNumberedName('SCREEN', ['CENTER'])).toBe('SCREEN 1');
  });

  it('takes the first free number', () => {
    expect(nextNumberedName('SCREEN', ['SCREEN 1', 'SCREEN 3'])).toBe('SCREEN 2');
    expect(nextNumberedName('Canvas', ['Canvas 2'])).toBe('Canvas 1');
    expect(nextNumberedName('Canvas', ['Canvas 1', 'Canvas 2'])).toBe('Canvas 3');
  });

  it('counts a name in another letter case as taken', () => {
    expect(nextNumberedName('SCREEN', ['screen 1'])).toBe('SCREEN 2');
  });
});
