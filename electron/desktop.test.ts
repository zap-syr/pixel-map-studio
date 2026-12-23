import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolveAppFile } from './appFiles.ts';
import { cleanFileName } from './fileNames.ts';
import { parseWindowState, placeWindow } from './windowBounds.ts';

describe('resolveAppFile', () => {
  const root = resolve('dist');

  it('serves files of the app folder', () => {
    expect(resolveAppFile(root, 'app://bundle/')).toBe(resolve(root, 'index.html'));
    expect(resolveAppFile(root, 'app://bundle/assets/a%20b.js?x=1')).toBe(resolve(root, 'assets/a b.js'));
  });

  it('refuses everything else', () => {
    for (const url of [
      'app://other/index.html',
      'file:///etc/passwd',
      'app://bundle/..%2f..%2fpackage.json',
      'app://bundle/..%5c..%5cpackage.json',
      'app://bundle/a%00.js',
      'app://bundle/%E0%A4%A',
    ]) {
      const file = resolveAppFile(root, url);
      // On macOS a backslash is an ordinary character of a name inside the folder
      if (file !== null) expect(file.startsWith(root)).toBe(true);
    }
    expect(resolveAppFile(root, 'app://bundle/..%2f..%2fpackage.json')).toBeNull();
    expect(resolveAppFile(root, 'app://other/index.html')).toBeNull();
  });
});

describe('cleanFileName', () => {
  it('keeps a good name', () => {
    expect(cleanFileName('Grid-Main-3840x1920.png')).toBe('Grid-Main-3840x1920.png');
  });

  it('never returns a path or a name Windows cannot write', () => {
    expect(cleanFileName('..\\..\\evil.png')).toBe('_.._evil.png');
    expect(cleanFileName('/etc/passwd.pdf')).toBe('_etc_passwd.pdf');
    expect(cleanFileName('CON.pixelmap')).toBe('_CON.pixelmap');
    expect(cleanFileName('...png')).toBe('file.png');
  });

  it('cuts a long name to what every system can store', () => {
    // Two bytes each in UTF-8
    expect(cleanFileName(`${'\u0416'.repeat(200)}.png`)).toBe(`${'\u0416'.repeat(120)}.png`);
    // Four bytes each, after one of a single byte: none is cut in half
    expect(cleanFileName(`a${'\u{1F600}'.repeat(100)}.png`)).toBe(`a${'\u{1F600}'.repeat(59)}.png`);
  });

  it('refuses other kinds of files', () => {
    expect(cleanFileName('run.exe')).toBeNull();
    expect(cleanFileName('png')).toBeNull();
    expect(cleanFileName('a.constructor')).toBeNull();
    expect(cleanFileName(5)).toBeNull();
  });
});

describe('window place', () => {
  const screen = { x: 0, y: 0, width: 1920, height: 1040 };

  it('restores a window that is on a display', () => {
    const saved = { x: 100, y: 50, width: 1300, height: 800 };
    expect(placeWindow(saved, [screen])).toEqual(saved);
  });

  it('centers a window whose display is gone and keeps it in bounds', () => {
    expect(placeWindow({ x: 3000, y: 50, width: 2500, height: 100 }, [screen])).toEqual({ width: 1920, height: 640 });
    expect(placeWindow(undefined, [screen])).toEqual({ width: 1440, height: 900 });
  });

  it('ignores a damaged state file', () => {
    expect(parseWindowState('{')).toBeNull();
    expect(parseWindowState('{"bounds":{"x":1}}')).toBeNull();
    expect(parseWindowState('{"bounds":{"x":1,"y":2,"width":3,"height":4}}')?.maximized).toBe(false);
  });
});
