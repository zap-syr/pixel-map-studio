import { describe, expect, it } from 'vitest';
import { formatCount, joinList, nextNumberedName } from './names';

describe('joinList', () => {
  it('uses commas and a final "and"', () => {
    expect(joinList(['1 screen'])).toBe('1 screen');
    expect(joinList(['1 screen', '2 canvases'])).toBe('1 screen and 2 canvases');
    expect(joinList(['1 screen', '2 canvases', '3 surfaces'])).toBe('1 screen, 2 canvases and 3 surfaces');
  });
});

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
