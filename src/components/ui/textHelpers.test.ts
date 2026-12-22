import { describe, expect, it } from 'vitest';
import { formatShortcut, resolveRename } from './textHelpers';

describe('resolveRename', () => {
  it('returns the trimmed new name', () => {
    expect(resolveRename('CENTER', '  LEFT ')).toBe('LEFT');
  });

  it('returns null for a blank draft so the original is restored', () => {
    expect(resolveRename('CENTER', '   ')).toBeNull();
    expect(resolveRename('CENTER', '')).toBeNull();
  });

  it('returns null when nothing changed', () => {
    expect(resolveRename('CENTER', 'CENTER ')).toBeNull();
  });
});

describe('formatShortcut', () => {
  it('keeps shortcuts as they are on Windows and Linux', () => {
    expect(formatShortcut('Ctrl+D', false)).toBe('Ctrl+D');
  });

  it('uses Cmd and Option on macOS', () => {
    expect(formatShortcut('Ctrl+Alt+D', true)).toBe('Cmd+Option+D');
    expect(formatShortcut('F2', true)).toBe('F2');
  });
});
