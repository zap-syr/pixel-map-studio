import { describe, expect, it } from 'vitest';
import { matchesModShortcut, type ShortcutKeyEvent } from './shortcuts';

const event = (patch: Partial<ShortcutKeyEvent>): ShortcutKeyEvent => ({
  key: 's',
  code: 'KeyS',
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  altKey: false,
  ...patch,
});

describe('matchesModShortcut', () => {
  it('matches Ctrl+letter on Windows and Linux', () => {
    expect(matchesModShortcut(event({ ctrlKey: true }), 's', false)).toBe(true);
    expect(matchesModShortcut(event({ ctrlKey: true, key: 'S' }), 's', false)).toBe(true);
  });

  it('matches Cmd+letter on macOS only', () => {
    expect(matchesModShortcut(event({ metaKey: true }), 's', true)).toBe(true);
    expect(matchesModShortcut(event({ ctrlKey: true }), 's', true)).toBe(false);
    expect(matchesModShortcut(event({ metaKey: true }), 's', false)).toBe(false);
  });

  it('ignores a bare letter and extra modifiers', () => {
    expect(matchesModShortcut(event({}), 's', false)).toBe(false);
    expect(matchesModShortcut(event({ ctrlKey: true, shiftKey: true }), 's', false)).toBe(false);
    expect(matchesModShortcut(event({ ctrlKey: true, altKey: true }), 's', false)).toBe(false);
  });

  it('matches by physical key on a non-Latin layout', () => {
    // Cyrillic letters on the S and O keys
    expect(matchesModShortcut(event({ ctrlKey: true, key: '\u044b', code: 'KeyS' }), 's', false)).toBe(true);
    expect(matchesModShortcut(event({ ctrlKey: true, key: '\u0449', code: 'KeyO' }), 'o', false)).toBe(true);
  });

  it('follows the printed letter on Dvorak and Colemak', () => {
    // Dvorak: the S letter sits on the physical O key
    expect(matchesModShortcut(event({ ctrlKey: true, key: 's', code: 'KeyO' }), 's', false)).toBe(true);
    expect(matchesModShortcut(event({ ctrlKey: true, key: 's', code: 'KeyO' }), 'o', false)).toBe(false);
    // Colemak: Ctrl+R (reload) is typed on the physical S key and must not save
    expect(matchesModShortcut(event({ ctrlKey: true, key: 'r', code: 'KeyS' }), 's', false)).toBe(false);
  });

  it('matches a comma by its sign, or by its key on a non-Latin layout', () => {
    expect(matchesModShortcut(event({ ctrlKey: true, key: ',', code: 'Comma' }), ',', false)).toBe(true);
    // Cyrillic on the comma key
    expect(matchesModShortcut(event({ ctrlKey: true, key: '\u0431', code: 'Comma' }), ',', false)).toBe(true);
    // AZERTY: the comma is elsewhere, and the comma key types a semicolon
    expect(matchesModShortcut(event({ ctrlKey: true, key: ',', code: 'KeyM' }), ',', false)).toBe(true);
    expect(matchesModShortcut(event({ ctrlKey: true, key: ';', code: 'Comma' }), ',', false)).toBe(false);
  });

  it('does not match another letter', () => {
    expect(matchesModShortcut(event({ ctrlKey: true, key: 'o', code: 'KeyO' }), 's', false)).toBe(false);
  });
});
